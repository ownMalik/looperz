import { db } from "@/db";
import { videos } from "@/db/schema";
import { resolveTikTokPlayUrl } from "@/lib/ingest";
import { eq } from "drizzle-orm";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const FRESH_MS = 3 * 60 * 60 * 1000;

// Redirects to a fresh direct video file (with audio) for TikTok videos.
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const vid = Number(id);
  if (!Number.isInteger(vid)) return new Response("bad id", { status: 400 });
  const [v] = await db.select().from(videos).where(eq(videos.id, vid)).limit(1);
  if (!v || v.platform !== "tiktok") return new Response("not found", { status: 404 });

  let url = v.playUrl;
  const stale = !v.playUrlAt || Date.now() - v.playUrlAt.getTime() > FRESH_MS;
  if (!url || stale || req.nextUrl.searchParams.has("refresh")) {
    const fresh = await resolveTikTokPlayUrl(v.url).catch(() => null);
    if (fresh) {
      url = fresh;
      await db.update(videos).set({ playUrl: fresh, playUrlAt: new Date() }).where(eq(videos.id, vid));
    }
  }
  if (!url) return new Response("unavailable", { status: 502 });
  return Response.redirect(url, 302);
}
