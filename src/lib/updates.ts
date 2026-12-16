/*
 * Module: updates
 * Purpose: notice that a newer build has shipped, and move to it.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * A tab left open on a planner stays open for weeks. Without this it keeps
 * running whatever shipped the day it was loaded, and a fix only reaches the
 * person who happens to reload.
 *
 * It is a file, not a service worker. The service worker route only helps a
 * tab that had one registered, which rules out Firefox on the desktop, a
 * first visit, and local development. A small JSON poll works everywhere.
 *
 * The poll is cheap and rare. Every ten minutes, and whenever the tab comes
 * back to the front - which is the moment that actually matters, because that
 * is when someone starts using it again.
 */

const FILE = "/version.json";

let loaded: string | null = null;

async function read(): Promise<string | null> {
  try {
    const res = await fetch(`${FILE}?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { id?: string };
    return body.id ?? null;
  } catch {
    // Offline, or the file is not there in this environment. Neither is worth
    // saying anything about.
    return null;
  }
}

export type Watcher = { stop: () => void };

/**
 * Calls `onNew` once, when the build on the server stops matching the one this
 * tab loaded. Whoever is called decides what to do about it - this module does
 * not reload anything itself, because the page knows what is unsaved and this
 * does not.
 */
export function watchForUpdates(onNew: () => void, everyMs = 10 * 60 * 1000): Watcher {
  let stopped = false;

  const check = async () => {
    if (stopped) return;
    const id = await read();
    if (!id) return;
    if (loaded === null) {
      loaded = id;
      return;
    }
    if (id !== loaded) {
      stopped = true;
      onNew();
    }
  };

  void check();
  const timer = setInterval(() => void check(), everyMs);
  const onFocus = () => void check();
  document.addEventListener("visibilitychange", onFocus);
  window.addEventListener("focus", onFocus);

  return {
    stop: () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    },
  };
}

/**
 * Clears the caches the service worker filled, so the reload fetches the new
 * build rather than being handed the old shell back.
 */
export async function dropCaches(): Promise<void> {
  try {
    if ("caches" in window) {
      const names = await caches.keys();
      await Promise.all(names.map((n) => caches.delete(n)));
    }
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.update();
  } catch {
    // Nothing here is required for the reload to work.
  }
}
