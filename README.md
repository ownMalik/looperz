<div align="center">

![Looperz logo](public/logo.svg)

# Looperz

**Endless trending videos. Never see the same video twice.**

An endless, full-screen, auto-looping feed of the most-viewed trending videos
from YouTube, TikTok, Instagram and Facebook. Every viewer gets a personal
feed — once you've seen a video, Looperz never shows it to you again.

</div>

## How it works

- Scroll (or press `↓` / `j` / `↑` / `k`) through an infinite vertical feed.
- Filter by platform: All, YouTube, TikTok, Instagram or Facebook.
- Press `+` (or the button in the top bar) to add your own trending video link.
- Press `m` to toggle sound.

## Brand assets

| Asset | File |
| --- | --- |
| Logo lockup (mark + wordmark) | [`public/logo.svg`](public/logo.svg) · [`public/logo.png`](public/logo.png) |
| Logo mark (loop + play, transparent) | [`public/logo-mark.svg`](public/logo-mark.svg) |
| Favicon / app icon | [`public/favicon.svg`](public/favicon.svg) · `public/icon-192.png` · `public/icon-512.png` |

The mark is a looping circular arrow wrapped around a play button, set on a
fuchsia-to-violet gradient — the endless loop, distilled.

## Run locally

```bash
npm install
# Requires a PostgreSQL database:
export DATABASE_URL="postgres://user:password@localhost:5432/looperz"
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), tap
**"Start watching with sound"**, and keep scrolling.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Build for production |
| `npm run start` | Start the production server |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Type-check with TypeScript |
