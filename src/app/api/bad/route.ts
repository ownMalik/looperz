import { db } from "@/db";
import { videos } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

// A video that cannot be embedded / played is hidden for everyone.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { videoId?: number } | null;
  const videoId = Number(body?.videoId);
  if (!Number.isInteger(videoId)) return Response.json({ error: "bad request" }, { status: 400 });
  await db.update(videos).set({ broken: true }).where(eq(videos.id, videoId));
  return Response.json({ ok: true });
}
