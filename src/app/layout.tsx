/*
 * Module: RootLayout
 * Purpose: the document shell, the fonts, and the theme applied before paint.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "Anno",
  description:
    "A year is a shape, not a to-do list. Birthdays, trips, projects and bills in one place, stored in your own Google Drive.",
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
      </body>
    </html>
  );
}
