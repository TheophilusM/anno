/*
 * Module: opengraph-image
 * Purpose: the card a link to Anno shows when it is posted somewhere.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-17
 *
 * Generated rather than drawn, so it cannot drift from the palette the way a
 * checked-in PNG does. A project that spreads by somebody pasting a link into
 * a thread is mostly judged on this image before anyone opens it.
 */

import { ImageResponse } from "next/og";

export const alt = "Anno - your whole year, in one place";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "90px",
          background: "linear-gradient(135deg, #0f1218 0%, #18233b 55%, #1d2f55 100%)",
          color: "white",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 34, fontWeight: 700 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 999,
              border: "4px solid #5b8bff",
              display: "flex",
            }}
          />
          Anno
        </div>
        <div style={{ marginTop: 44, fontSize: 86, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>
          Your whole year,
        </div>
        <div style={{ display: "flex", fontSize: 86, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>
          in one place<span style={{ color: "#f0a330" }}>.</span>
        </div>
        <div style={{ marginTop: 40, fontSize: 32, color: "rgba(255,255,255,0.62)", maxWidth: 880 }}>
          Plans, trips, projects and bills - kept in your own Google Drive, not on my server.
        </div>
      </div>
    ),
    size,
  );
}
