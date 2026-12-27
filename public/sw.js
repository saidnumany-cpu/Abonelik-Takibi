// Abonelik Takip – tek service worker (önbellek + push bildirimleri)
// Sürümü değiştirince eski önbellekler otomatik silinir.
// Uygulama bir alt yolda çalışıyor (ör. /abonelik-takibi/); tüm yollar kayıt kapsamına göre kurulur.
const BASE = new URL(self.registration.scope).pathname;
const CACHE = "abonelik-takip-v4";
const PRECACHE = [
  "",
  "manifest.json",
  "icon.svg",
  "icon-192.png",
  "icon-512.png",
  "apple-touch-icon.png",
  "favicon.svg",
].map((path) => BASE + path);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Firebase, Google girişi vb. dış istekler ve API'ye hiç dokunma
  if (url.origin !== self.location.origin || url.pathname.startsWith(BASE + "api/")) return;

  // Sayfa açılışları: önce ağ (her zaman güncel sürüm), çevrimdışıysa önbellek
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(BASE, copy));
          return response;
        })
        .catch(() => caches.match(BASE))
    );
    return;
  }

  // Derlenmiş dosyalar (assets/*) ve ikonlar: önce önbellek, yoksa ağdan alıp sakla
  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok && (url.pathname.startsWith(BASE + "assets/") || PRECACHE.includes(url.pathname))) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
    )
  );
});

self.addEventListener("push", (event) => {
  let data = {};

  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }

  const notification = data.notification || {};
  const customData = data.data || {};

  const title = notification.title || customData.title || data.title || "Abonelik Takip";
  const body = notification.body || customData.body || data.body || "Yeni bildirimin var.";

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: BASE + "icon-192.png",
      badge: BASE + "badge-96.png",
      tag: "abonelik-takip-reminder",
      renotify: true,
      requireInteraction: true,
      data: {
        url: customData.url || BASE,
      },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const targetUrl = event.notification.data?.url || BASE;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientsArr) => {
      // Aynı alan adındaki portfolyo sekmesini değil, yalnızca bu uygulamanın sekmesini öne getir
      for (const client of clientsArr) {
        const path = new URL(client.url).pathname;
        const isApp = path.startsWith(BASE) || path + "/" === BASE;
        if (isApp && "focus" in client) return client.focus();
      }

      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
