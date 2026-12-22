"use client";

import { useEffect, useRef, useState } from "react";

export interface FeedItem {
  id: number;
  platform: "youtube" | "tiktok" | "instagram" | "facebook";
  externalId: string;
  url: string;
  title: string;
  author: string;
  thumbnail: string | null;
  views: number;
  durationSec: number;
}

interface PlayerProps {
  item: FeedItem;
  soundOn: boolean;
  /** autoplay with sound was refused by the browser */
  onSoundBlocked: () => void;
  /** the video can't be played – skip it */
  onBroken: () => void;
}

/* ------------------------------ TikTok ------------------------------ */

export function NativePlayer({ item, soundOn, onSoundBlocked, onBroken }: PlayerProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const retried = useRef(false);
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = !soundOn;
    if (soundOn && v.paused && !paused) v.play().catch(() => undefined);
  }, [soundOn, paused]);

  async function start() {
    const v = ref.current;
    if (!v) return;
    v.muted = !soundRef.current;
    try {
      await v.play();
    } catch {
      // Browser refused autoplay with sound: play muted and ask for a tap.
      v.muted = true;
      onSoundBlocked();
      v.play().catch(() => undefined);
    }
  }

  function toggle() {
    const v = ref.current;
    if (!v) return;
    if (v.paused) {
      setPaused(false);
      v.play().catch(() => undefined);
    } else {
      setPaused(true);
      v.pause();
    }
  }

  return (
    <div className="absolute inset-0 bg-black">
      <video
        ref={ref}
        src={`/api/media/${item.id}`}
        poster={item.thumbnail ?? undefined}
        className="h-full w-full object-contain"
        autoPlay
        loop
        playsInline
        preload="auto"
        onLoadedData={start}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (v.duration) setProgress(v.currentTime / v.duration);
        }}
        onError={(e) => {
          if (!retried.current) {
            retried.current = true;
            e.currentTarget.src = `/api/media/${item.id}?refresh=1`;
            e.currentTarget.load();
          } else {
            onBroken();
          }
        }}
        onClick={toggle}
      />
      {paused && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="rounded-full bg-black/50 p-5 text-4xl text-white">▶</div>
        </div>
      )}
      <ProgressBar value={progress} />
    </div>
  );
}

/* ------------------------------ YouTube ----------------------------- */

interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  mute(): void;
  unMute(): void;
  setVolume(v: number): void;
  seekTo(s: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  destroy(): void;
}
interface YTNamespace {
  Player: new (
    el: HTMLElement,
    opts: {
      videoId: string;
      width: string;
      height: string;
      playerVars: Record<string, string | number>;
      events: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
        onError?: (e: { data: number }) => void;
      };
    },
  ) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytReady: Promise<void> | null = null;
function loadYT(): Promise<void> {
  if (!ytReady) {
    ytReady = new Promise((resolve) => {
      if (window.YT?.Player) return resolve();
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        resolve();
      };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(s);
    });
  }
  return ytReady;
}

export function YouTubePlayer({ item, soundOn, onSoundBlocked, onBroken }: PlayerProps) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;
  const cbs = useRef({ onSoundBlocked, onBroken });
  cbs.current = { onSoundBlocked, onBroken };

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    let guard: ReturnType<typeof setTimeout> | undefined;
    const container = host.current;
    if (!container) return;

    loadYT().then(() => {
      if (cancelled || !window.YT) return;
      const el = document.createElement("div");
      container.appendChild(el);
      player.current = new window.YT.Player(el, {
        videoId: item.externalId,
        width: "100%",
        height: "100%",
        playerVars: {
          autoplay: 1,
          controls: 0,
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          iv_load_policy: 3,
          disablekb: 1,
          fs: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            const p = player.current;
            if (!p) return;
            if (soundRef.current) {
              p.unMute();
              p.setVolume(100);
            } else p.mute();
            p.playVideo();
            // If playback hasn't started shortly, autoplay-with-sound was blocked.
            guard = setTimeout(() => {
              const pl = player.current;
              if (pl && pl.getPlayerState() !== 1) {
                pl.mute();
                pl.playVideo();
                cbs.current.onSoundBlocked();
              }
            }, 2000);
          },
          onStateChange: (e) => {
            if (e.data === 0) {
              // ended -> loop
              player.current?.seekTo(0, true);
              player.current?.playVideo();
            }
          },
          onError: () => cbs.current.onBroken(),
        },
      });
      timer = setInterval(() => {
        const p = player.current;
        if (p && typeof p.getDuration === "function") {
          const d = p.getDuration();
          if (d) setProgress(p.getCurrentTime() / d);
        }
      }, 300);
    });

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      if (guard) clearTimeout(guard);
      try {
        player.current?.destroy();
      } catch {
        /* ignore */
      }
      player.current = null;
      container.innerHTML = "";
    };
  }, [item.externalId]);

  useEffect(() => {
    const p = player.current;
    if (!p || typeof p.mute !== "function") return;
    if (soundOn) {
      p.unMute();
      p.setVolume(100);
    } else p.mute();
  }, [soundOn]);

  function toggle() {
    const p = player.current;
    if (!p) return;
    if (p.getPlayerState() === 1) {
      p.pauseVideo();
      setPaused(true);
    } else {
      p.playVideo();
      setPaused(false);
    }
  }

  return (
    <div className="absolute inset-0 bg-black">
      <div ref={host} className="absolute inset-0 [&_iframe]:h-full [&_iframe]:w-full" />
      <div className="absolute inset-0" onClick={toggle} />
      {paused && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="rounded-full bg-black/50 p-5 text-4xl text-white">▶</div>
        </div>
      )}
      <ProgressBar value={progress} />
    </div>
  );
}

/* ------------------------ Instagram / Facebook ---------------------- */

export function EmbedPlayer({ item }: PlayerProps) {
  const src =
    item.platform === "instagram"
      ? `https://www.instagram.com/reel/${item.externalId}/embed/`
      : `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(item.url)}&show_text=false&autoplay=true&mute=0&width=560`;
  return (
    <div className="absolute inset-0 overflow-y-auto bg-black">
      <iframe
        src={src}
        title={item.title}
        className="h-full min-h-full w-full border-0"
        allow="autoplay; encrypted-media; clipboard-write; picture-in-picture; fullscreen"
        allowFullScreen
      />
    </div>
  );
}

function ProgressBar({ value }: { value: number }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-white/20">
      <div className="h-full bg-white" style={{ width: `${Math.min(1, value) * 100}%` }} />
    </div>
  );
}
