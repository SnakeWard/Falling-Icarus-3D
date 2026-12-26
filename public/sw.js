const CACHE = "falling-icarus-3d-v1";
const AUDIO = ["cathedral-of-the-maw.mp3","death-last-bell.mp3","death-last-transmission.mp3","death-seraph-fall.mp3","death-space-between.mp3","fifth-seal-dreadnought.mp3","seraph-formation-echo-harmonics.mp3","seraph-formation-gravity-choir.mp3","seraph-formation-iron-orbit.mp3","seraph-formation-the-voice-below.mp3","seraph-repose-changing-of-the-guard.mp3","seventh-seal-omega.mp3"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(AUDIO.map(file => `./${file}`))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (event.request.mode === "navigate" || url.pathname.endsWith("/index.html")) {
    event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
    return;
  }
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request).then(response => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then(cache => cache.put(event.request, copy));
    }
    return response;
  })));
});
