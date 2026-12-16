import type { NextConfig } from "next";

/*
 * Security headers.
 *
 * connect-src is the one that earns its keep here. Keys and plans live in this
 * origin, and an allowlist of four Google hosts means that even script which
 * somehow runs on the page has nowhere to send what it reads. That is a real
 * limit on the damage, where most of the other headers are hygiene.
 *
 * script-src carries 'unsafe-inline' and that is a known weakness, not an
 * oversight. Removing it needs per-request nonces, which needs middleware,
 * which makes every route dynamic and gives up static rendering for the whole
 * app. The trade taken is: keep the app static and a pure client, and spend the
 * protection budget on connect-src, object-src and frame-ancestors instead.
 * Revisit if this ever grows a server for another reason.
 *
 * microphone=(self) is deliberate. The assistant needs it; nothing else does.
 */

const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://accounts.google.com https://apis.google.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://lh3.googleusercontent.com https://*.googleusercontent.com",
  "font-src 'self' data:",
  [
    "connect-src 'self'",
    "https://www.googleapis.com",
    "https://accounts.google.com",
    "https://oauth2.googleapis.com",
    "https://generativelanguage.googleapis.com",
  ].join(" "),
  "frame-src https://accounts.google.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const headers = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  // An access token can end up in this document. Nothing downstream needs to
  // know where a request came from, so nothing downstream is told.
  { key: "Referrer-Policy", value: "no-referrer" },
  {
    key: "Permissions-Policy",
    value: "microphone=(self), camera=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers }];
  },
};

export default config;
