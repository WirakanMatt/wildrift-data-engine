const SCOPE = new URL(self.registration.scope);
const CACHE_PREFIX = `wr-engine:${encodeURIComponent(SCOPE.pathname)}:`;
const CACHE_NAME = `${CACHE_PREFIX}v1`;
const INDEX_URL = new URL("index.html", SCOPE).href;
const ASSETS_PATH = new URL("assets/", SCOPE).pathname;
const API_PATH = new URL("api/latest/", SCOPE).pathname;
const REQUIRED_DATA = ["meta.json", "champions.json", "items.json", "runes.json"];
const OPTIONAL_DATA = ["presets.json", "meta_ranks.json", "matchups_wr.json"];

async function cacheShell(cache, response) {
  const html = await response.clone().text();
  // Vite lists the entry script, static module preloads, and CSS in the built HTML.
  const assets = Array.from(html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)=["']([^"']+)["']/gi))
    .map(([, path]) => new URL(path, response.url || INDEX_URL))
    .filter((url) => url.origin === SCOPE.origin && url.pathname.startsWith(ASSETS_PATH));
  if (!assets.some((url) => url.pathname.endsWith(".js"))) {
    throw new Error("App entry script missing from the offline shell.");
  }
  await Promise.all(assets.map(async (url) => {
    if (!(await cache.match(url.href))) await cache.add(url.href);
  }));
  await cache.put(INDEX_URL, response);
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const shell = await fetch(INDEX_URL, { cache: "reload" });
    if (!shell.ok) throw new Error("Unable to cache the app shell.");
    await Promise.all([
      cacheShell(cache, shell),
      cache.addAll(REQUIRED_DATA.map((file) => new URL(`api/latest/${file}`, SCOPE).href)),
      cache.addAll(["favicon.svg", "manifest.webmanifest"].map((file) => new URL(file, SCOPE).href)),
      Promise.allSettled(OPTIONAL_DATA.map((file) => cache.add(new URL(`api/latest/${file}`, SCOPE).href))),
    ]);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== SCOPE.origin) return;

  const navigation = request.mode === "navigate"
    && (url.pathname === SCOPE.pathname || url.pathname === new URL(INDEX_URL).pathname);
  const api = url.pathname.startsWith(API_PATH) && url.pathname.endsWith(".json");
  const asset = url.pathname.startsWith(ASSETS_PATH) || ["favicon.svg", "manifest.webmanifest"]
    .some((file) => url.pathname === new URL(file, SCOPE).pathname);
  if (!navigation && !api && !asset) return;

  const cache = caches.open(CACHE_NAME);
  const cached = cache.then((store) => store.match(navigation ? INDEX_URL : request)).catch(() => undefined);
  const network = fetch(request, { cache: "no-cache" });
  const refresh = Promise.all([cache, network]).then(async ([store, response]) => {
    if (!response.ok) return;
    if (navigation) await cacheShell(store, response.clone());
    else await store.put(request, response.clone());
  });

  event.waitUntil(refresh.catch(() => {}));
  event.respondWith(cached.then((response) => response ?? network));
});
