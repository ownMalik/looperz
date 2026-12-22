"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Logo, LogoMark } from "./Logo";
import { EmbedPlayer, NativePlayer, YouTubePlayer, type FeedItem } from "./players";

const TABS = [
  { key: "all", label: "All" },
  { key: "youtube", label: "YouTube" },
  { key: "tiktok", label: "TikTok" },
  { key: "instagram", label: "Instagram" },
  { key: "facebook", label: "Facebook" },
] as const;

const BADGE: Record<string, string> = {
  youtube: "bg-red-600",
  tiktok: "bg-fuchsia-600",
  instagram: "bg-pink-600",
  facebook: "bg-blue-600",
};

const fmt = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

function getVisitor(): string {
  // Migrate visitors from the old TrendLoop key so their "seen" history (and
  // the server-side record keyed by this id) carries over to Looperz.
  let id =
    localStorage.getItem("looperz_visitor") ?? localStorage.getItem("trendloop_visitor");
  if (!id) {
    id = crypto.randomUUID();
  }
  localStorage.setItem("looperz_visitor", id);
  return id;
}

export default function Feed() {
  const [started, setStarted] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [platform, setPlatform] = useState<string>("all");
  const [items, setItems] = useState<FeedItem[]>([]);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [empty, setEmpty] = useState(false);
  const [showAdd, setShowAdd] = useState(false);

  const visitor = useRef("");
  const loadingRef = useRef(false);
  const idsRef = useRef<Set<number>>(new Set());
  const platformRef = useRef(platform);
  const generation = useRef(0);
  const scroller = useRef<HTMLDivElement>(null);
  const skipped = useRef<Set<number>>(new Set());

  const loadMore = useCallback(async () => {
    if (loadingRef.current || !visitor.current) return;
    loadingRef.current = true;
    setLoading(true);
    const gen = generation.current;
    try {
      const qs = new URLSearchParams({
        visitor: visitor.current,
        platform: platformRef.current,
        limit: "8",
        exclude: [...idsRef.current].slice(-300).join(","),
      });
      const res = await fetch(`/api/feed?${qs}`);
      const data = (await res.json()) as { items?: FeedItem[] };
      if (gen !== generation.current) return;
      const fresh = (data.items ?? []).filter((i) => !idsRef.current.has(i.id));
      fresh.forEach((i) => idsRef.current.add(i.id));
      setItems((prev) => [...prev, ...fresh]);
      if (!fresh.length) setEmpty(true);
      else setEmpty(false);
    } catch {
      /* retry on next scroll */
    } finally {
      if (gen === generation.current) {
        loadingRef.current = false;
        setLoading(false);
      }
    }
  }, []);

  const reset = useCallback(
    (p: string) => {
      generation.current++;
      loadingRef.current = false;
      idsRef.current = new Set();
      platformRef.current = p;
      setItems([]);
      setActive(0);
      setEmpty(false);
      scroller.current?.scrollTo({ top: 0 });
      void loadMore();
    },
    [loadMore],
  );

  // start (user gesture => sound allowed)
  function start() {
    visitor.current = getVisitor();
    setStarted(true);
    setSoundOn(true);
    void loadMore();
  }

  // observe which slide is active
  useEffect(() => {
    const root = scroller.current;
    if (!root || !started) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting && e.intersectionRatio > 0.6) {
            setActive(Number((e.target as HTMLElement).dataset.index));
          }
        }
      },
      { root, threshold: [0.6] },
    );
    root.querySelectorAll("[data-index]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [items.length, started]);

  // mark as seen + prefetch more
  useEffect(() => {
    const it = items[active];
    if (!it || !started) return;
    fetch("/api/seen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitor: visitor.current, videoId: it.id }),
    }).catch(() => undefined);
    if (active >= items.length - 4) void loadMore();
  }, [active, items, started, loadMore]);

  // keyboard navigation
  useEffect(() => {
    if (!started) return;
    const onKey = (e: KeyboardEvent) => {
      if (showAdd) return;
      if (e.key === "ArrowDown" || e.key === "j") go(1);
      if (e.key === "ArrowUp" || e.key === "k") go(-1);
      if (e.key === "m") setSoundOn((s) => !s);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function go(dir: number) {
    const el = scroller.current;
    if (el) el.scrollBy({ top: dir * el.clientHeight, behavior: "smooth" });
  }

  function markBroken(it: FeedItem) {
    if (skipped.current.has(it.id)) return;
    skipped.current.add(it.id);
    fetch("/api/bad", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoId: it.id }),
    }).catch(() => undefined);
    setTimeout(() => go(1), 300);
  }

  function changePlatform(p: string) {
    if (p === platform) return;
    setPlatform(p);
    reset(p);
  }

  if (!started) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-6 bg-gradient-to-b from-zinc-900 via-black to-black px-6 text-center text-white">
        <Logo
          stacked
          markClassName="h-24 w-24 drop-shadow-[0_0_45px_rgba(217,70,239,0.45)]"
          textClassName="text-6xl"
        />
        <p className="max-w-sm text-zinc-300">
          An endless feed of the most-viewed trending videos from YouTube, TikTok, Instagram and
          Facebook. You never see the same video twice.
        </p>
        <button
          onClick={start}
          className="rounded-full bg-white px-8 py-4 text-lg font-bold text-black shadow-lg transition hover:scale-105 active:scale-95"
        >
          🔊 Start watching with sound
        </button>
        <p className="text-xs text-zinc-500">Browsers only allow sound after a tap – that&apos;s why this button exists.</p>
      </div>
    );
  }

  return (
    <div className="relative h-dvh w-full bg-black text-white">
      {/* top bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center gap-2 bg-gradient-to-b from-black/80 to-transparent px-3 pb-6 pt-3">
        <div className="pointer-events-auto flex shrink-0 items-center rounded-full bg-black/40 p-1 backdrop-blur">
          <LogoMark className="h-6 w-6" />
          <span className="hidden pl-1.5 pr-1.5 text-base font-black leading-none tracking-tight min-[420px]:inline">
            looper<span className="text-fuchsia-400">z</span>
          </span>
        </div>
        <div className="pointer-events-auto mx-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-full bg-black/40 p-1 backdrop-blur">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => changePlatform(t.key)}
              className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-semibold transition ${
                platform === t.key ? "bg-white text-black" : "text-white/80 hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="pointer-events-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-fuchsia-600 text-xl font-bold shadow"
          title="Add a video link"
        >
          +
        </button>
      </div>

      <div
        ref={scroller}
        className="h-full snap-y snap-mandatory overflow-y-scroll [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((it, i) => {
          const isActive = i === active;
          const wide = it.platform === "youtube" && it.durationSec > 75;
          const embed = it.platform === "instagram" || it.platform === "facebook";
          return (
            <section
              key={it.id}
              data-index={i}
              className="flex h-dvh w-full snap-start snap-always items-center justify-center overflow-hidden"
            >
              <div
                className={`relative overflow-hidden bg-zinc-900 md:rounded-2xl ${
                  wide
                    ? "aspect-video w-full max-w-5xl"
                    : "h-full w-full max-w-[min(100%,calc(100dvh*9/16))] md:h-[calc(100dvh-1.5rem)]"
                }`}
              >
                {it.thumbnail && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={it.thumbnail}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 h-full w-full object-cover opacity-60 blur-sm"
                  />
                )}
                {isActive && it.platform === "youtube" && (
                  <YouTubePlayer
                    key={it.id}
                    item={it}
                    soundOn={soundOn}
                    onSoundBlocked={() => setSoundOn(false)}
                    onBroken={() => markBroken(it)}
                  />
                )}
                {isActive && it.platform === "tiktok" && (
                  <NativePlayer
                    key={it.id}
                    item={it}
                    soundOn={soundOn}
                    onSoundBlocked={() => setSoundOn(false)}
                    onBroken={() => markBroken(it)}
                  />
                )}
                {isActive && embed && (
                  <EmbedPlayer
                    key={it.id}
                    item={it}
                    soundOn={soundOn}
                    onSoundBlocked={() => undefined}
                    onBroken={() => markBroken(it)}
                  />
                )}

                {/* badge */}
                <span
                  className={`absolute left-3 top-14 z-10 rounded-md px-2 py-0.5 text-xs font-bold uppercase tracking-wide ${BADGE[it.platform]}`}
                >
                  {it.platform}
                </span>

                {/* caption */}
                {!embed && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-1 z-10 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-4 pr-16 pt-16">
                    <div className="text-sm font-bold">{it.author && `@${it.author}`}</div>
                    <div className="line-clamp-2 text-sm text-white/90">{it.title}</div>
                    {it.views > 0 && (
                      <div className="mt-1 text-xs text-white/70">👁 {fmt.format(it.views)} views</div>
                    )}
                  </div>
                )}

                {/* action rail */}
                <div className="absolute bottom-24 right-2 z-20 flex flex-col items-center gap-3">
                  <RailButton
                    onClick={() => setSoundOn((s) => !s)}
                    label={soundOn ? "Sound on" : "Muted"}
                    pulse={!soundOn && isActive}
                  >
                    {soundOn ? "🔊" : "🔇"}
                  </RailButton>
                  <a
                    href={it.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-lg backdrop-blur hover:bg-black/70"
                    title="Open original"
                  >
                    ↗
                  </a>
                  <RailButton onClick={() => go(1)} label="Next">
                    ⌄
                  </RailButton>
                </div>

                {!soundOn && isActive && (
                  <button
                    onClick={() => setSoundOn(true)}
                    className="absolute left-1/2 top-24 z-20 -translate-x-1/2 animate-pulse rounded-full bg-white px-4 py-2 text-sm font-bold text-black shadow-lg"
                  >
                    🔇 Tap for sound
                  </button>
                )}
              </div>
            </section>
          );
        })}

        <section className="flex h-dvh snap-start items-center justify-center px-6 text-center">
          {loading ? (
            <div className="flex flex-col items-center gap-3 text-zinc-400">
              <div className="h-10 w-10 animate-spin rounded-full border-4 border-zinc-700 border-t-white" />
              Finding fresh trending videos…
            </div>
          ) : empty ? (
            <div className="max-w-xs space-y-3 text-zinc-300">
              <p>
                {platform === "instagram" || platform === "facebook"
                  ? `No unseen ${platform} videos yet. ${platform === "instagram" ? "Instagram" : "Facebook"} has no public trending feed, so paste links of viral videos with the + button.`
                  : "You've caught up for now."}
              </p>
              <div className="flex justify-center gap-2">
                <button
                  onClick={() => void loadMore()}
                  className="rounded-full bg-white px-4 py-2 font-semibold text-black"
                >
                  Try again
                </button>
                <button
                  onClick={() => setShowAdd(true)}
                  className="rounded-full bg-fuchsia-600 px-4 py-2 font-semibold"
                >
                  + Add link
                </button>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      {showAdd && (
        <AddModal
          onClose={() => setShowAdd(false)}
          onAdded={() => {
            setShowAdd(false);
            reset(platformRef.current);
          }}
        />
      )}
    </div>
  );
}

function RailButton({
  children,
  onClick,
  label,
  pulse,
}: {
  children: React.ReactNode;
  onClick: () => void;
  label: string;
  pulse?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-lg backdrop-blur hover:bg-black/70 ${
        pulse ? "ring-2 ring-white" : ""
      }`}
    >
      {children}
    </button>
  );
}

function AddModal({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) setErr(data.error ?? "Could not add this link");
      else onAdded();
    } catch {
      setErr("Network error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md space-y-4 rounded-2xl bg-zinc-900 p-5 text-white"
      >
        <h2 className="text-lg font-bold">Add a trending video</h2>
        <p className="text-sm text-zinc-400">
          Paste a YouTube, TikTok, Instagram or Facebook video link. It joins the shared feed and each
          viewer sees it once.
        </p>
        <input
          autoFocus
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://www.instagram.com/reel/…"
          className="w-full rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 outline-none focus:border-fuchsia-500"
        />
        {err && <p className="text-sm text-red-400">{err}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-zinc-300">
            Cancel
          </button>
          <button
            disabled={busy || !url}
            className="rounded-lg bg-fuchsia-600 px-4 py-2 font-semibold disabled:opacity-50"
          >
            {busy ? "Adding…" : "Add"}
          </button>
        </div>
      </form>
    </div>
  );
}
