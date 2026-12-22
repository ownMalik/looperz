import { db } from "@/db";
import { videos } from "@/db/schema";
import { ingestRound, type Platform } from "@/lib/ingest";
import { and, desc, eq, notInArray, sql } from "drizzle-orm";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PLATFORMS = ["youtube", "tiktok", "instagram", "facebook"];

async function unseenOne(visitor: string, platform: string, exclude: number[], limit: number) {
  const conds = [
    eq(videos.broken, false),
    sql`not exists (select 1 from seen s where s.video_id = ${videos.id} and s.visitor_id = ${visitor})`,
  ];
  if (platform !== "all") conds.push(eq(videos.platform, platform));
  if (exclude.length) conds.push(notInArray(videos.id, exclude));
  return db
    .select()
    .from(videos)
    .where(and(...conds))
    .orderBy(desc(videos.views))
    .limit(limit);
}

async function unseen(visitor: string, platform: string, exclude: number[], limit: number) {
  if (platform !== "all") return unseenOne(visitor, platform, exclude, limit);
  // take the top of each platform so every source is represented
  const lists = await Promise.all(PLATFORMS.map((p) => unseenOne(visitor, p, exclude, 40)));
  return lists.flat();
}

/** Interleave platforms so the feed alternates sources, each ordered by views. */
function interleave<T extends { platform: string }>(rows: T[], limit: number): T[] {
  const buckets = new Map<string, T[]>();
  for (const r of rows) {
    if (!buckets.has(r.platform)) buckets.set(r.platform, []);
    buckets.get(r.platform)!.push(r);
  }
  const lists = [...buckets.values()];
  const out: T[] = [];
  let i = 0;
  while (out.length < limit && lists.some((l) => l.length)) {
    const l = lists[i % lists.length];
    const next = l.shift();
    if (next) out.push(next);
    i++;
  }
  return out;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const visitor = (sp.get("visitor") ?? "").slice(0, 64);
  if (!visitor) return Response.json({ error: "visitor required" }, { status: 400 });
  const platformParam = sp.get("platform") ?? "all";
  const platform = PLATFORMS.includes(platformParam) ? platformParam : "all";
  const limit = Math.min(Number(sp.get("limit") ?? 8) || 8, 20);
  const exclude = (sp.get("exclude") ?? "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 500);

  let pool = await unseen(visitor, platform, exclude, 120);

  // Never run dry: keep pulling fresh trending videos until there is enough supply.
  let attempts = 0;
  const missing = () =>
    platform !== "all"
      ? []
      : (["youtube", "tiktok"] as Platform[]).filter(
          (p) => pool.filter((v) => v.platform === p).length < 2,
        );
  while ((pool.length < limit || missing().length) && attempts < 4) {
    attempts++;
    const miss = missing();
    if (miss.length && pool.length >= limit) {
      await Promise.all(miss.map((p) => ingestRound(p)));
    } else {
      await ingestRound(platform as Platform | "all");
    }
    pool = await unseen(visitor, platform, exclude, 120);
  }
  // top up in the background so the next request is instant
  if (pool.length < limit * 6 && platform !== "instagram" && platform !== "facebook") {
    void ingestRound(platform as Platform | "all").catch(() => 0);
  }

  const items = interleave(pool, limit).map((v) => ({
    id: v.id,
    platform: v.platform,
    externalId: v.externalId,
    url: v.url,
    title: v.title,
    author: v.author,
    thumbnail: v.thumbnail,
    views: v.views,
    durationSec: v.durationSec,
  }));
  return Response.json({ items });
}
