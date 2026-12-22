import { useId } from "react";

/**
 * Looperz brand mark: a looping circular arrow around a play button,
 * on a fuchsia-to-violet gradient rounded square.
 */
export function LogoMark({ className = "h-10 w-10" }: { className?: string }) {
  const gid = `lz-${useId().replace(/:/g, "")}`;
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label="Looperz logo">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#e879f9" />
          <stop offset="55%" stopColor="#d946ef" />
          <stop offset="100%" stopColor="#8b5cf6" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${gid})`} />
      {/* loop arrow */}
      <path
        d="M42.3 17.3 A18 18 0 1 1 21.7 17.3"
        fill="none"
        stroke="#fff"
        strokeWidth="5"
        strokeLinecap="round"
      />
      {/* arrowhead */}
      <path
        d="M48 21.3 L44.3 12.6 L38.6 20.8 Z"
        fill="#fff"
        stroke="#fff"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {/* play button */}
      <path
        d="M28.5 24.5 L28.5 39.5 L41 32 Z"
        fill="#fff"
        stroke="#fff"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface LogoProps {
  markClassName?: string;
  textClassName?: string;
  /** Stack the mark above the wordmark (splash screens) instead of beside it. */
  stacked?: boolean;
}

/** Full Looperz lockup: mark + "looperz" wordmark with a gradient "z". */
export function Logo({
  markClassName = "h-10 w-10",
  textClassName = "text-2xl",
  stacked = false,
}: LogoProps) {
  return (
    <div className={`flex ${stacked ? "flex-col items-center gap-4" : "items-center gap-2.5"}`}>
      <LogoMark className={markClassName} />
      <span className={`font-black tracking-tight ${textClassName}`}>
        looper
        <span className="bg-gradient-to-r from-fuchsia-400 to-violet-500 bg-clip-text text-transparent">
          z
        </span>
      </span>
    </div>
  );
}
