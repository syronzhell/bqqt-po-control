const CACHE = "bqqt-po-v2125";
const SHELL = ["/", "/manifest.webmanifest", "/favicon.svg", "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).catch(() => undefined));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))));
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== self.location.origin) return;
  const url = new URL(event.request.url);
  const cacheFirst = url.pathname.startsWith("/_next/static/") || (SHELL.includes(url.pathname) && url.pathname !== "/");
  if (cacheFirst) {
    event.respondWith(caches.match(event.request).then((cached) => {
      const network = fetch(event.request).then((response) => {
        if (response.ok) event.waitUntil(caches.open(CACHE).then((cache) => cache.put(event.request, response.clone())));
        return response;
      }).catch(() => cached);
      return cached || network;
    }));
    return;
  }
  event.respondWith(fetch(event.request).catch(() => caches.match(event.request).then((cached) => cached || caches.match("/"))));
});

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : "Order baru masuk." }; }
  const title = data.title || "BQQT PO — Order baru";
  const options = {
    body: data.body || "Order baru masuk. Tap untuk memeriksa.",
    icon: "/icon-192.png",
    badge: "/badge-96.png",
    tag: data.tag || "bqqt-new-order",
    renotify: true,
    data: { url: data.url || "/?open=orders" },
  };
  event.waitUntil(Promise.all([
    self.registration.showNotification(title, options),
    self.navigator && self.navigator.setAppBadge ? self.navigator.setAppBadge(data.badge === 0 ? 0 : Number(data.badge || 1)) : Promise.resolve(),
  ]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/?open=orders", self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
    for (const client of clients) {
      if ("focus" in client) { client.navigate(target); return client.focus(); }
    }
    return self.clients.openWindow(target);
  }));
});
