const CACHE_PREFIX = "emi-isg-";
const CACHE_NAME = "emi-isg-v3";
const APP_SHELL = ["/", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
    const response = await cache.match("/");
    if (response) {
      const html = await response.text();
      const assetUrls = new Set();
      const assetPattern = /(?:src|href)=["']([^"']+)["']/g;
      let match;
      while ((match = assetPattern.exec(html)) !== null) {
        const url = match[1];
        if (url.startsWith("/assets/")) assetUrls.add(url);
      }
      await Promise.all([...assetUrls].map(async (url) => {
        try {
          const assetResponse = await fetch(url, { cache: "reload" });
          if (assetResponse.ok) await cache.put(url, assetResponse);
        } catch { /* Keep installation available when an optional asset fails. */ }
      }));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname === "/manifest.webmanifest") {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try { return await fetch(request); }
      catch { return new Response("{}", { status: 503, headers: { "Content-Type": "application/manifest+json; charset=utf-8" } }); }
    })());
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match("/");
      if (cached) return cached;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2500);
        const response = await fetch(request, { signal: controller.signal });
        clearTimeout(timer);
        if (response.ok) await cache.put("/", response.clone());
        return response;
      } catch {
        return new Response("Uygulama çevrimdışı kullanılamıyor. İnternet bağlantısı varken uygulamayı bir kez açın.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }
    })());
    return;
  }

  if (url.pathname.startsWith("/assets/")) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        return new Response("Kaynak çevrimdışı önbellekte bulunamadı.", { status: 504, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }
    })());
  }
});
