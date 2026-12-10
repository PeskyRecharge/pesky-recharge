const CACHE_NAME = "pesky-app-shell-v25";
const CORE_ASSETS = [
  "/css/index.css",
  "/manifest.json",
  "/img/peskycc.png",
  "/img/peskydd.jpg",
];

async function cacheAsset(cache, url) {
  const response = await fetch(url, { cache: "reload" });
  if (!response.ok) {
    throw new Error(`Unable to precache ${url}: ${response.status}`);
  }
  await cache.put(url, response);
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const shellResponse = await fetch("/index.html", { cache: "reload" });
    if (!shellResponse.ok) {
      throw new Error(`Unable to precache /index.html: ${shellResponse.status}`);
    }

    const shellHtml = await shellResponse.clone().text();
    await cache.put("/index.html", shellResponse.clone());
    await cache.put("/", shellResponse.clone());

    const buildAssets = [...shellHtml.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
      .map(([, path]) => new URL(path, self.location.origin))
      .filter((url) => url.origin === self.location.origin && url.pathname.startsWith("/assets/"))
      .map((url) => url.href);
    const assets = [...new Set([...CORE_ASSETS, ...buildAssets])];

    await Promise.all(assets.map((url) => cacheAsset(cache, url)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter((name) => name.startsWith("pesky-") && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  const isAppNavigation = request.mode === "navigate";
  const isStaticAsset = /\.(?:js|css|png|jpe?g|svg|webp|woff2?|ttf|ico|json)$/i.test(url.pathname);

  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    (!isAppNavigation && !isStaticAsset)
  ) {
    return;
  }

  const cacheKey = isAppNavigation ? url.pathname : request;
  const cachePromise = caches.open(CACHE_NAME);

  if (url.pathname.startsWith("/assets/")) {
    event.respondWith((async () => {
      const cache = await cachePromise;
      const cachedResponse = await cache.match(request, { ignoreVary: true });
      if (cachedResponse) return cachedResponse;

      const networkResponse = await fetch(request);
      if (networkResponse.ok && networkResponse.type === "basic") {
        await cache.put(request, networkResponse.clone());
      }
      return networkResponse;
    })());
    return;
  }

  const refreshPromise = cachePromise.then(async (cache) => {
    const response = await fetch(request);
    if (response.ok && response.type === "basic") {
      await cache.put(cacheKey, response.clone());
    }
    return response;
  });

  event.waitUntil(refreshPromise.then(() => undefined, () => undefined));
  event.respondWith((async () => {
    const cache = await cachePromise;
    const cachedResponse = await cache.match(cacheKey, {
      ignoreSearch: true,
      ignoreVary: true,
    });
    if (cachedResponse) return cachedResponse;

    try {
      const networkResponse = await refreshPromise;
      if (networkResponse.ok) return networkResponse;
    } catch (error) {
      if (!isAppNavigation) throw error;
    }

    if (isAppNavigation) {
      const appShell = await cache.match("/index.html", { ignoreVary: true });
      if (appShell) return appShell;
    }

    return Response.error();
  })());
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data?.text() || "" };
  }

  event.waitUntil(self.registration.showNotification(payload.title || "PESKY RECHARGE", {
    body: payload.body || payload.message || "You have a new notification.",
    icon: payload.icon || "/img/pesky4.png",
    badge: payload.badge || "/img/pesky4.png",
    data: { url: payload.url || "/notification-center.html" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = new URL("/notification-center.html", self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes("notification-center.html") && "focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});
