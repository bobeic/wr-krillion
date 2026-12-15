import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ladder",
  description: "Name the rarest Wild Rift answer. Climb from Iron to Challenger.",
};

// Fonts load from Google Fonts in the browser: next/font/google downloads them at build time, which fails on the
// GitHub Actions runner ("next/font/google queries have exactly one entry").
const FONTS =
  "https://fonts.googleapis.com/css2?family=Barlow+Semi+Condensed:wght@400;500;600&family=Cinzel:wght@600;800&display=swap";

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="antialiased">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={FONTS} />
      </head>
      <body>{children}</body>
    </html>
  );
}
