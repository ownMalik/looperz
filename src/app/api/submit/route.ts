import { db } from "@/db";
import { videos } from "@/db/schema";
import { resolveTikTokPlayUrl } from "@/lib/ingest";

export const dynamic = "force-dynamic";

interface Parsed {
  platform: "youtube" | "tiktok" | "instagram" | "facebook";
  externalId: string;
  url: string;
}

async function parse(raw: string): Promise<Parsed | null> {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  let host = u.hostname.replace(/^(www|m|mobile|web)\./, "");

  // expand short links (vm.tiktok.com, fb.watch, ...)
  if (["vm.tiktok.com", "vt.tiktok.com", "fb.watch", "tiktok.com/t"].includes(host) || u.pathname.startsWith("/t/")) {
    try {
      const r = await fetch(u.toString(), { redirect: "follow", signal: AbortSignal.timeout(10000) });
      u = new URL(r.url);
      host = u.hostname.replace(/^(www|m|mobile|web)\./, "");
    } catch {
      /* keep original */
    }
  }

  if (host === "youtu.be") {
    const id = u.pathname.slice(1).split("/")[0];
    return id ? { platform: "youtube", externalId: id, url: `https://www.youtube.com/watch?v=${id}` } : null;
  }
  if (host.endsWith("youtube.com")) {
    const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/);
    const id = m?.[1] ?? u.searchParams.get("v");
    return id ? { platform: "youtube", externalId: id, url: `https://www.youtube.com/watch?v=${id}` } : null;
  }
  if (host.endsWith("tiktok.com")) {
    const m = u.pathname.match(/\/video\/(\d+)/);
    return m
      ? { platform: "tiktok", externalId: m[1], url: `https://www.tiktok.com${u.pathname}` }
      : null;
  }
  if (host.endsWith("instagram.com")) {
    const m = u.pathname.match(/\/(?:p|reel|reels|tv)\/([\w-]+)/);
    return m
      ? { platform: "instagram", externalId: m[1], url: `https://www.instagram.com/reel/${m[1]}/` }
      : null;
  }
  if (host.endsWith("facebook.com") || host === "fb.com") {
    const id =
      u.searchParams.get("v") ??
      u.pathname.match(/\/(?:reel|videos|share\/[rv])\/(\w+)/)?.[1] ??
      u.pathname.match(/\/videos\/[^/]+\/(\d+)/)?.[1];
    if (!id) return null;
    return { platform: "facebook", externalId: id, url: `https://www.facebook.com${u.pathname}${u.search}` };
  }
  return null;
}

async function meta(p: Parsed): Promise<{ title: string; author: string; thumbnail: string | null }> {
  try {
    if (p.platform === "youtube" || p.platform === "tiktok") {
      const endpoint =
        p.platform === "youtube"
          ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(p.url)}`
          : `https://www.tiktok.com/oembed?url=${encodeURIComponent(p.url)}`;
      const r = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
      if (r.ok) {
        const j = (await r.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
        return { title: j.title ?? "", author: j.author_name ?? "", thumbnail: j.thumbnail_url ?? null };
      }
    }
  } catch {
    /* ignore */
  }
  return { title: "", author: "", thumbnail: null };
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { url?: string } | null;
  if (!body?.url) return Response.json({ error: "Paste a video link" }, { status: 400 });
  const p = await parse(body.url);
  if (!p) {
    return Response.json(
      { error: "Unsupported link. Use a YouTube, TikTok, Instagram or Facebook video URL." },
      { status: 400 },
    );
  }
  const m = await meta(p);
  let playUrl: string | null = null;
  if (p.platform === "tiktok") playUrl = await resolveTikTokPlayUrl(p.url).catch(() => null);

  const title = m.title || `${p.platform[0].toUpperCase()}${p.platform.slice(1)} video`;
  await db
    .insert(videos)
    .values({
      platform: p.platform,
      externalId: p.externalId,
      url: p.url,
      title: title.slice(0, 300),
      author: m.author,
      thumbnail: m.thumbnail,
      playUrl,
      playUrlAt: playUrl ? new Date() : null,
    })
    .onConflictDoUpdate({
      target: [videos.platform, videos.externalId],
      set: { broken: false },
    });
  return Response.json({ ok: true, platform: p.platform });
}
