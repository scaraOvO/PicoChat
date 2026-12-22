const version = "pico-shell-4";
const files = [
  "/",
  "/app.js",
  "/app.css",
  "/icon.png",
  "/manifest.webmanifest",
  "/pico192.png",
  "/pico512.png",
];
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(version)
      .then((c) => c.addAll(files))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (
    e.request.method !== "GET" ||
    u.origin !== location.origin ||
    !files.includes(u.pathname)
  )
    return;
  e.respondWith(
    fetch(e.request)
      .then(async (r) => {
        if (r.ok) await (await caches.open(version)).put(u.pathname, r.clone());
        return r;
      })
      .catch(() => caches.match(u.pathname)),
  );
});
