import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import { PwaRegistrar } from "@/components/PwaRegistrar";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://127.0.0.1:3000";

export const viewport: Viewport = {
  themeColor: "#06070b",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "CareSeat.AI",
  applicationName: "CareSeat.AI",
  manifest: "/manifest.json",
  description:
    "CareSeat.AI — Ergonomic cinema seat comfort selector for neck, spine, eye-level sightlines, and step-free accessibility before booking on BookMyShow.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "CareSeat.AI",
  },
  openGraph: {
    title: "CareSeat.AI",
    siteName: "CareSeat.AI",
    description:
      "Every Angle. Pure Comfort. Find ergonomic cinema seats before you book on BookMyShow.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "CareSeat.AI",
    description:
      "Every Angle. Pure Comfort. Ergonomic cinema seat selector for neck, spine & eye-level comfort.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#06070b] text-zinc-100 font-sans selection:bg-blue-500/30 selection:text-blue-100">
        <PwaRegistrar />
        {children}
      </body>
    </html>
  );
}
