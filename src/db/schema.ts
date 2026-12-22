import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const videos = pgTable(
  "videos",
  {
    id: serial("id").primaryKey(),
    platform: text("platform").notNull(), // youtube | tiktok | instagram | facebook
    externalId: text("external_id").notNull(),
    url: text("url").notNull(),
    title: text("title").notNull().default(""),
    author: text("author").notNull().default(""),
    thumbnail: text("thumbnail"),
    views: bigint("views", { mode: "number" }).notNull().default(0),
    durationSec: integer("duration_sec").notNull().default(0),
    region: text("region"),
    broken: boolean("broken").notNull().default(false),
    // Cached direct media URL (TikTok) - these links expire so we refresh them.
    playUrl: text("play_url"),
    playUrlAt: timestamp("play_url_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("videos_platform_ext_uq").on(t.platform, t.externalId),
    index("videos_views_idx").on(t.views),
  ],
);

export const seen = pgTable(
  "seen",
  {
    visitorId: text("visitor_id").notNull(),
    videoId: integer("video_id").notNull(),
    seenAt: timestamp("seen_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.visitorId, t.videoId] }),
    index("seen_visitor_idx").on(t.visitorId),
  ],
);

export type Video = typeof videos.$inferSelect;
