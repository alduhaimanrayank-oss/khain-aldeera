// Minimal service worker: exists only so the PWA is installable.
// No fetch handler on purpose — the game is live/online; nothing is cached,
// so a deploy is always picked up by a plain refresh.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
