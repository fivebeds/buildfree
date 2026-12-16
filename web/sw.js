// Keeps a copy of BuildFree's own files on the phone or computer, so the app
// opens even without signal. When there's a connection, files always come
// from the server (so updates show right away) and the copy is refreshed;
// without one, the copy is used. Calls to the API aren't handled here:
// offline.js does that inside the page.
const CACHE = "buildfree-app-v1";
const FILES = ["./", "index.html", "i18n.js", "offline.js", "estimates.js", "invoices.js", "time.js", "quickbooks.js", "photos.js", "summary.js", "files.js", "datamove.js", "location.js", "portal-admin.js",
  "manifest.json", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];

self.addEventListener("install", (e) => {
  // One missing file (like icons when running from source) shouldn't stop the rest.
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(FILES.map((f) => c.add(f).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("buildfree-app-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/__saved/")) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(async () => {
        const c = await caches.open(CACHE);
        return (await c.match(req, { ignoreSearch: true }))
          || (req.mode === "navigate" && url.pathname === "/" ? await c.match("index.html") : undefined)
          || Response.error();
      }));
});
