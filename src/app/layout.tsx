/*
 * Module: RootLayout
 * Purpose: the document shell, the fonts, and the theme applied before paint.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "./providers";

const DESCRIPTION =
  "A year is a shape, not a to-do list. Birthdays, trips, projects and bills in one place, stored in your own Google Drive.";

export const metadata: Metadata = {
  // Needed for the card below to resolve: without it a shared link shows the
  // bare URL, which for something that spreads by being posted is most of the
  // first impression.
  metadataBase: new URL("https://annoplanner.com"),
  title: "Anno",
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: "Anno",
    title: "Anno - your whole year, in one place",
    description: DESCRIPTION,
    url: "/",
  },
  twitter: { card: "summary_large_image", title: "Anno", description: DESCRIPTION },
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Anno" },
  icons: { icon: "/icons/icon.svg", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#3b6cf6" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1218" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { BOOT_SCRIPT } from "@/lib/theme";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Before first paint, or a dark-mode user gets a white flash on every load. */}
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body>
        <Providers>{children}</Providers>
        {/*
          Counts page views and measures how fast pages load. Both are
          cookieless and neither can see a plan: the plans never leave the
          browser for anywhere but the person's own Google account, which is
          the claim that actually matters and is still true. The questions
          page says plainly that these two are here - an MIT project whose
          selling point is privacy cannot have a privacy answer that its own
          source contradicts.
        */}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
