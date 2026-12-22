import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Looperz – endless trending videos",
  description:
    "Looperz is an endless feed of the most-viewed trending videos from YouTube, TikTok, Instagram and Facebook. Never see the same video twice.",
  applicationName: "Looperz",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    shortcut: "/favicon.svg",
  },
  openGraph: {
    title: "Looperz – endless trending videos",
    description:
      "An endless feed of the most-viewed trending videos from YouTube, TikTok, Instagram and Facebook. Never see the same video twice.",
    siteName: "Looperz",
    images: [{ url: "/logo.png", width: 1200, height: 370, alt: "Looperz logo" }],
    type: "website",
  },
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
