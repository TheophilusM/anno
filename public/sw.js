/*
 * A deliberately dull service worker: it caches the shell so the app opens on a
 * plane, and never caches a Google API response, because a stale plan that
 * looks live is worse than no plan at all.
 */

const SHELL = "anno-shell-v2";
const PRECACHE = [
  "/", "/year", "/all", "/money", "/review", "/shared", "/storage", "/item", "/faq", "/privacy",
  "/manifest.webmanifest", "/icons/icon-192.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    /*
     * One at a time rather than addAll, which rejects the whole install if a
     * single URL misses - and then nothing at all is cached and the app has
     * no offline mode, with nothing on screen to say so.
     */
    caches
      .open(SHELL)
      .then((cache) => Promise.all(PRECACHE.map((url) => cache.add(url).catch(() => {}))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        const copy = response.clone();
        caches.open(SHELL).then((cache) => cache.put(request, copy));
        return response;
      })
      .catch(() => caches.match(request).then((hit) => hit || caches.match("/"))),
  );
});
