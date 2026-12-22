const SHOP_SHELL = "lf-shop-v3";
self.addEventListener("install", event => {
  event.waitUntil(caches.open(SHOP_SHELL).then(cache => cache.addAll(["/compra-offline.html", "/compra-local.js"])));
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith("lf-shop-") && key !== SHOP_SHELL) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (["/compra-local.js","/compra-offline.html"].includes(url.pathname)) {
    event.respondWith(caches.open(SHOP_SHELL).then(async cache => await cache.match(url.pathname) || fetch(request)));
  } else if (request.mode === "navigate" && ["/", "/kitchen/compra", "/kitchen/compra/"].includes(url.pathname)) {
    if (self.navigator.onLine === false) {
      event.respondWith(caches.open(SHOP_SHELL).then(cache => cache.match("/compra-offline.html")));
      return;
    }
    event.respondWith(fetch(request, { cache: "no-store" }).catch(async () => (await caches.open(SHOP_SHELL)).match("/compra-offline.html")));
  }
});

function buildNotificationPayload(event) {
  if (!event?.data) {
    return {
      title: "Lunchfy",
      body: "",
      data: {}
    };
  }

  try {
    const parsed = event.data.json();
    return {
      title: parsed?.title || "Lunchfy",
      body: parsed?.body || "",
      data: parsed?.data || {}
    };
  } catch {
    return {
      title: "Lunchfy",
      body: event.data.text() || "",
      data: {}
    };
  }
}

function resolveNotificationUrl(data = {}) {
  const targetUrl = new URL("/kitchen/semana", self.location.origin);
  const safeUrl = String(data?.url || "").trim();

  if (safeUrl) {
    try {
      const url = new URL(safeUrl, self.location.origin);
      if (url.origin === self.location.origin && /^https?:$/.test(url.protocol) && !url.username && !url.password) {
        return url.href;
      }
    } catch {
      // Continuar con la URL por defecto.
    }
  }

  if (data?.targetDate) {
    targetUrl.searchParams.set("date", String(data.targetDate));
  }
  if (data?.mealType) {
    targetUrl.searchParams.set("mealType", String(data.mealType));
  }
  return targetUrl.toString();
}

self.addEventListener("push", (event) => {
  const payload = buildNotificationPayload(event);

  event.waitUntil(
    self.registration.showNotification(payload.title || "Lunchfy", {
      body: payload.body || "",
      ...(payload.data?.type === "COOK_TIMER" ? { tag: payload.data.tag } : {}),
      data: payload.data || {},
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png"
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification?.close?.();

  event.waitUntil((async () => {
    const targetUrl = resolveNotificationUrl(event.notification?.data || {});
    const clientsList = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true
    });

    for (const client of clientsList) {
      const clientUrl = new URL(client.url, self.location.origin);
      if (clientUrl.origin !== self.location.origin) {
        continue;
      }

      await client.focus();
      if ("navigate" in client) {
        await client.navigate(targetUrl);
      }
      return;
    }

    if (self.clients.openWindow) {
      await self.clients.openWindow(targetUrl);
    }
  })());
});
