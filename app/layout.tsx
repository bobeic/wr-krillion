import type { Metadata } from "next";
import { Barlow_Semi_Condensed, Cinzel } from "next/font/google";
import "./globals.css";

const cinzel = Cinzel({ variable: "--font-cinzel", subsets: ["latin"], weight: ["600", "800"] });
const barlow = Barlow_Semi_Condensed({ variable: "--font-barlow", subsets: ["latin"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: "Ladder",
  description: "Name the rarest Wild Rift answer. Climb from Iron to Challenger.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${cinzel.variable} ${barlow.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
