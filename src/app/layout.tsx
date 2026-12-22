import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "TrendLoop – endless trending videos",
  description:
    "Endless feed of the most-viewed trending videos from YouTube, TikTok, Instagram and Facebook. Never see the same video twice.",
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="overflow-hidden bg-black text-white antialiased">{children}</body>
    </html>
  );
}
