const CACHE_PREFIX = "emi-isg-";
const CACHE_NAME = "emi-isg-v2";
const APP_SHELL = ["/", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);

    // Cache the application entry point and manifest first.
    await cache.addAll(APP_SHELL);

    // Vite generates fingerprinted JS/CSS asset URLs in index.html.
    // Pre-cache these exact URLs so the app can start without a network.
    const response = await cache.match("/");
    if (response) {
      const html = await response.text();
      const assetUrls = new Set();
      const assetPattern = /(?:src|href)=["']([^"']+)["']/g;
      let match;
      while ((match = assetPattern.exec(html)) !== null) {
        const url = match[1];
        if (url.startsWith("/") && url !== "/" && !url.startsWith("//")) {
          if (url.startsWith("/assets/")) assetUrls.add(url);
        }
      }
      await Promise.all([...assetUrls].map(async (url) => {
        try {
          const assetResponse = await fetch(url, { cache: "reload" });
          if (assetResponse.ok) await cache.put(url, assetResponse);
        } catch {
          // A failed optional asset should not prevent SW installation.
        }
      }));
    }

    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // Never cache writes or cross-origin requests (e.g. Supabase API calls).
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  // The manifest is served from the app shell cache when offline.
  if (url.pathname === "/manifest.webmanifest") {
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
        return new Response("{}", {
          status: 503,
          headers: { "Content-Type": "application/manifest+json; charset=utf-8" }
        });
      }
    })());
    return;
  }

  // Navigation requests use the cached app entry point as offline fallback.
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put("/", response.clone());
        }
        return response;
      } catch {
        return (await caches.match("/")) || new Response("Uygulama çevrimdışı kullanılamıyor.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      }
    })());
    return;
  }

  // Same-origin static resources: cache-first, then network and update cache.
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
        return new Response("Kaynak çevrimdışı önbellekte bulunamadı.", {
          status: 504,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      }
    })());
  }
});
