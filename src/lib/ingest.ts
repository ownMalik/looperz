import { db } from "@/db";
import { videos } from "@/db/schema";
import { sql } from "drizzle-orm";

export type Platform = "youtube" | "tiktok" | "instagram" | "facebook";

type NewVideo = typeof videos.$inferInsert;

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];

/* ------------------------------------------------------------------ */
/* TikTok – public trending ("For You") feed per region                */
/* ------------------------------------------------------------------ */

const TT_REGIONS = [
  "US", "GB", "IN", "BR", "ID", "MX", "PH", "TR", "DE", "FR", "ES", "IT",
  "JP", "KR", "CA", "AU", "SA", "EG", "NG", "ZA", "PK", "TH", "VN", "AR",
  "CO", "PL", "NL", "MY", "AE", "BD",
];

let lastTikwm = 0;
async function tikwmThrottle() {
  const wait = lastTikwm + 1200 - Date.now();
  if (wait > 0) await sleep(wait);
  lastTikwm = Date.now();
}

interface TikwmItem {
  video_id: string;
  region?: string;
  title?: string;
  cover?: string;
  origin_cover?: string;
  duration?: number;
  play?: string;
  play_count?: number;
  author?: { unique_id?: string; nickname?: string };
}

export async function ingestTikTok(): Promise<number> {
  const region = pick(TT_REGIONS);
  await tikwmThrottle();
  const res = await fetch(
    `https://www.tikwm.com/api/feed/list?region=${region}&count=30`,
    { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) },
  );
  if (!res.ok) return 0;
  const json = (await res.json()) as { data?: TikwmItem[] };
  const items = json.data ?? [];
  const rows: NewVideo[] = items
    .filter((i) => i.video_id && i.play && (i.duration ?? 0) <= 600)
    .map((i) => ({
      platform: "tiktok",
      externalId: String(i.video_id),
      url: `https://www.tiktok.com/@${i.author?.unique_id ?? "user"}/video/${i.video_id}`,
      title: (i.title ?? "").slice(0, 300),
      author: i.author?.nickname || i.author?.unique_id || "",
      thumbnail: i.origin_cover || i.cover || null,
      views: Number(i.play_count ?? 0),
      durationSec: Number(i.duration ?? 0),
      region: i.region ?? region,
      playUrl: i.play,
      playUrlAt: new Date(),
    }));
  return upsert(rows);
}

/** Resolve a fresh direct mp4 link for a TikTok video. */
export async function resolveTikTokPlayUrl(pageUrl: string): Promise<string | null> {
  await tikwmThrottle();
  const res = await fetch(
    `https://www.tikwm.com/api/?url=${encodeURIComponent(pageUrl)}&hd=0`,
    { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) },
  );
  if (!res.ok) return null;
  const json = (await res.json()) as { data?: { play?: string } };
  return json.data?.play ?? null;
}

/* ------------------------------------------------------------------ */
/* YouTube – most-viewed recent videos across many topics              */
/* ------------------------------------------------------------------ */

const YT_TOPICS = [
  "#shorts", "#shorts funny", "#shorts viral", "#shorts trending", "#shorts satisfying",
  "#shorts dance", "#shorts music", "#shorts food", "#shorts sports", "#shorts football",
  "#shorts gaming", "#shorts animals", "#shorts cute cats", "#shorts dogs", "#shorts comedy",
  "#shorts prank", "#shorts challenge", "#shorts magic", "#shorts cars", "#shorts travel",
  "#shorts life hacks", "#shorts diy", "#shorts science", "#shorts fails", "#shorts reaction",
  "#shorts basketball", "#shorts fitness", "#shorts makeup", "#shorts fashion", "#shorts art",
  "#shorts movie scenes", "#shorts anime", "#shorts minecraft", "#shorts roblox",
  "#shorts cooking", "#shorts street food", "#shorts talent", "#shorts singing", "#shorts rap",
  "#shorts skateboard", "#shorts mrbeast", "#shorts memes", "#shorts relaxing", "#shorts nature",
  "viral video", "trending now", "most viewed today", "music video new", "movie trailer",
  "funny moments", "highlights", "best goals", "new song official",
];

// Filters: sort by view count + video type + upload date (today / week / month) + duration (<4 min, 4-20 min)
const YT_FILTERS = ["CAMSBggCEAEYAQ%3D%3D", "CAMSBggDEAEYAQ%3D%3D", "CAMSBggEEAEYAQ%3D%3D", "CAMSBggCEAEYAg%3D%3D", "CAMSBggDEAEYAg%3D%3D", "CAMSBggEEAEYAg%3D%3D"];

function parseCount(text: string | undefined): number {
  if (!text) return 0;
  const m = text.replace(/,/g, "").match(/([\d.]+)\s*([KMB])?/i);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  const mult = { K: 1e3, M: 1e6, B: 1e9 }[(m[2] ?? "").toUpperCase() as "K"] ?? 1;
  return Math.round(n * mult);
}

function parseDuration(t: string | undefined): number {
  if (!t) return 0;
  return t.split(":").reduce((acc, p) => acc * 60 + Number(p), 0);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function collectRenderers(node: any, out: any[]) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const n of node) collectRenderers(n, out);
    return;
  }
  if (node.videoRenderer) out.push(node.videoRenderer);
  for (const k of Object.keys(node)) {
    if (k === "videoRenderer") continue;
    collectRenderers(node[k], out);
  }
}

function findToken(node: any): string | null {
  if (!node || typeof node !== "object") return null;
  if (node.continuationCommand?.token) return node.continuationCommand.token;
  for (const k of Object.keys(node)) {
    const t = findToken(node[k]);
    if (t) return t;
  }
  return null;
}

function rendererToVideo(r: any): NewVideo | null {
  const id: string | undefined = r.videoId;
  if (!id) return null;
  const dur = parseDuration(r.lengthText?.simpleText);
  if (!dur || dur > 900) return null; // skip live streams and very long videos
  const views = parseCount(r.viewCountText?.simpleText);
  if (views < 30_000) return null;
  return {
    platform: "youtube",
    externalId: id,
    url: `https://www.youtube.com/watch?v=${id}`,
    title: (r.title?.runs?.map((x: any) => x.text).join("") ?? "").slice(0, 300),
    author: r.ownerText?.runs?.[0]?.text ?? "",
    thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    views,
    durationSec: dur,
  };
}

export async function ingestYouTube(): Promise<number> {
  const q = pick(YT_TOPICS);
  const sp = pick(YT_FILTERS);
  const res = await fetch(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=${sp}`,
    {
      headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9", Cookie: "CONSENT=YES+1" },
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!res.ok) return 0;
  const html = await res.text();
  const m = html.match(/ytInitialData\s*=\s*(\{[\s\S]+?\});\s*<\/script>/);
  if (!m) return 0;
  const data = JSON.parse(m[1]);
  const renderers: any[] = [];
  collectRenderers(data, renderers);

  // second page through the continuation token for more supply
  try {
    const token = findToken(data);
    const key = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1];
    if (token && key) {
      const r2 = await fetch(`https://www.youtube.com/youtubei/v1/search?key=${key}`, {
        method: "POST",
        headers: { "User-Agent": UA, "Content-Type": "application/json" },
        body: JSON.stringify({
          context: { client: { clientName: "WEB", clientVersion: "2.20250101.00.00", hl: "en", gl: "US" } },
          continuation: token,
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (r2.ok) collectRenderers(await r2.json(), renderers);
    }
  } catch {
    /* page 1 is enough */
  }

  const rows = renderers.map(rendererToVideo).filter((v): v is NewVideo => !!v);
  return upsert(rows);
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/* ------------------------------------------------------------------ */
/* Shared                                                              */
/* ------------------------------------------------------------------ */

async function upsert(rows: NewVideo[]): Promise<number> {
  if (!rows.length) return 0;
  const unique = new Map<string, NewVideo>();
  for (const r of rows) unique.set(`${r.platform}:${r.externalId}`, r);
  const list = [...unique.values()];
  const inserted = await db
    .insert(videos)
    .values(list)
    .onConflictDoUpdate({
      target: [videos.platform, videos.externalId],
      set: {
        views: sql`greatest(${videos.views}, excluded.views)`,
        playUrl: sql`coalesce(excluded.play_url, ${videos.playUrl})`,
        playUrlAt: sql`coalesce(excluded.play_url_at, ${videos.playUrlAt})`,
      },
    })
    .returning({ id: videos.id, createdAt: videos.createdAt });
  // count genuinely new rows (created within the last few seconds)
  const cutoff = Date.now() - 5000;
  return inserted.filter((r) => r.createdAt.getTime() > cutoff).length;
}

const running = new Map<string, Promise<number>>();

/** Run one ingestion round (single-flight per platform so parallel requests share work). */
export function ingestRound(platform: Platform | "all" = "all"): Promise<number> {
  const existing = running.get(platform);
  if (existing) return existing;
  const p = (async () => {
    const jobs: Promise<number>[] = [];
    if (platform === "all" || platform === "youtube") jobs.push(ingestYouTube().catch(() => 0));
    if (platform === "all" || platform === "tiktok") jobs.push(ingestTikTok().catch(() => 0));
    return (await Promise.all(jobs)).reduce((a, b) => a + b, 0);
  })().finally(() => {
    running.delete(platform);
  });
  running.set(platform, p);
  return p;
}
