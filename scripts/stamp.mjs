/*
 * Writes public/version.json before every build.
 *
 * The app polls it so a running tab can tell that a newer build has shipped.
 * Doing it by file rather than by service worker means it works on a browser
 * with no service worker, in a tab that was opened before one registered, and
 * in local development.
 */

import { writeFileSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";

mkdirSync("public", { recursive: true });

const stamp = {
  id: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? randomUUID().slice(0, 12),
  built: new Date().toISOString(),
};

writeFileSync("public/version.json", JSON.stringify(stamp, null, 2) + "\n");
console.log(`version ${stamp.id} ${stamp.built}`);
