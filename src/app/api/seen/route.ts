import { db } from "@/db";
import { seen } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { visitor?: string; videoId?: number } | null;
  const visitor = body?.visitor?.slice(0, 64);
  const videoId = Number(body?.videoId);
  if (!visitor || !Number.isInteger(videoId)) {
    return Response.json({ error: "bad request" }, { status: 400 });
  }
  await db.insert(seen).values({ visitorId: visitor, videoId }).onConflictDoNothing();
  return Response.json({ ok: true });
}
