/* Service Worker PWA — ENO CONNECT */
const CACHE_NAME = "eno-connect-pwa-v4";

const CORE_ASSETS = [
  "/",
  "/index.html",
  "/decouvrir-eno.html",
  "/connexion.html",
  "/espace.html",
  "/offline.html",
  "/404.html",
  "/manifest.webmanifest",
  "/assets/css/styles.css",
  "/assets/js/config.js",
  "/assets/js/app.js",
  "/assets/js/ui.js",
  "/assets/js/auth.js",
  "/assets/js/workspace.js",
  "/assets/js/supabase-client.js",
  "/assets/js/media-uploader.js",
  "/assets/img/logo-eno-connect.png",
  "/assets/img/favicon.png",
  "/assets/img/icon-192.png",
  "/assets/img/icon-512.png",
  "/data/eno-keur-massar.json",
  "/assets/media/photos/eno-01.jpg",
  "/assets/media/photos/eno-02.jpg",
  "/assets/media/thumbs/eno-03.jpg",
  "/assets/media/thumbs/eno-04.jpg",
  "/assets/media/thumbs/eno-16.jpg",
  "/assets/media/thumbs/eno-27.jpg",
  "/assets/media/thumbs/eno-30.jpg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Ne jamais mettre en cache les appels dynamiques Supabase / Cloudinary / OpenStreetMap tuiles
  if (
    url.hostname.includes("supabase.co") ||
    url.hostname.includes("cloudinary.com") ||
    url.hostname.includes("tile.openstreetmap.org")
  ) {
    return;
  }

  // Navigation HTML : network-first avec fallback cache puis offline.html
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          return res;
        })
        .catch(() =>
          caches.match(req).then((cached) => cached || caches.match("/offline.html"))
        )
    );
    return;
  }

  // Assets locaux & médias : stale-while-revalidate
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res && res.status === 200) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
  }
});
