// Served as /sw.js by src/pages/sw.js.ts. It lets the installed website open without a connection.
//
// Pages always come from the network. The only copies are the last home page and the page that says
// there is no connection, each with the files it needs. Nothing of another website goes through
// here: not Firestore, the accounts, the pictures of events nor the maps.
const VERSION = '__VERSION__';
const FILES = `${VERSION}-files`;
const bookOf = (lang) => `${VERSION}-${lang}`;
const NAMES = [FILES, bookOf('en'), bookOf('es')];
const HOME = { en: '/', es: '/es/' };
const OFFLINE = { en: '/offline.html', es: '/es/offline.html' };
const EVENTS = { en: '/events.json', es: '/es/events.json' };
/** Files of older versions leave when there are more than these. */
const MAX_FILES = 150;

const langOf = (path) => (path === '/es' || path.startsWith('/es/') ? 'es' : 'en');
const isGood = (res) => res.ok && res.type === 'basic' && !res.redirected;
/** Names that change with the content. The others are in VERSION. */
const isFile = (path) => /^\/(_astro|fonts)\/|^\/(icon|shortcut|apple-touch-icon|favicon)[\w-]*\.(png|svg|ico)$/.test(path);
const find = (path) => caches.match(path, { ignoreVary: true });

async function fetchFile(request) {
  const path = new URL(request.url ?? request, location.origin).pathname;
  const kept = await find(path);
  if (kept) return kept;
  const res = await fetch(request);
  if (isGood(res)) {
    const copy = res.clone();
    const cache = await caches.open(FILES);
    await cache.put(path, copy).catch(() => {}); // Without room, it works as before.
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_FILES)).map((key) => cache.delete(key)));
  }
  return res;
}

/** What a page or a script needs to be seen. What it loads later, such as the map, is left out. */
function needsOf(path, text) {
  if (path.endsWith('.js')) return [...text.matchAll(/(?:from|import)\s*["'](\.\/[^"']+\.js)["']/g)].map((m) => new URL(m[1], location.origin + path).pathname);
  if (path.endsWith('.css')) return [];
  return [...text.matchAll(/["'(](\/(?:_astro|fonts)\/[^"')?]+)["')]/g)].map((m) => m[1]);
}

/** Copies the home page with all its files, or nothing: the copy from before stays whole. */
async function keepHome(lang, home) {
  const book = await caches.open(bookOf(lang));
  const last = await book.match(HOME[lang]);
  if (last && (await last.text()) === (await home.clone().text())) return;
  const found = new Map();
  const add = async (path, res) => {
    found.set(path, null);
    const got = res ?? (await (isFile(path) ? fetchFile(path) : fetch(path)));
    if (!isGood(got)) throw new Error(`${path} answered ${got.status}`);
    found.set(path, got);
    if (/\.(woff2|png|svg|ico)$/.test(path)) return;
    const needs = needsOf(path, await got.clone().text());
    await Promise.all(needs.filter((x) => !found.has(x)).map((x) => add(x)));
  };
  await Promise.all([add(HOME[lang], home), add(OFFLINE[lang])]);
  // The files first, so that no page is ever without them.
  const pages = [HOME[lang], OFFLINE[lang]];
  for (const [path, res] of found) if (!pages.includes(path)) await book.put(path, res);
  for (const path of pages) await book.put(path, found.get(path));
  for (const key of await book.keys()) {
    const { pathname } = new URL(key.url);
    if (!found.has(pathname) && pathname !== EVENTS[lang]) await book.delete(key);
  }
}

async function page(event, { pathname }) {
  const lang = langOf(pathname);
  const isHome = pathname === HOME[lang];
  try {
    // Not even the copy of the browser: it may be ten minutes old.
    const res = await fetch(new Request(event.request, { cache: 'no-cache' }));
    if (isHome && isGood(res)) event.waitUntil(keepHome(lang, res.clone()).catch(() => {}));
    return res;
  } catch (error) {
    const copy = isHome && (await find(pathname));
    if (copy) return new Response((await copy.text()).replace('<html ', '<html data-copy '), { headers: copy.headers }); // It says that it is a copy.
    const kept = await find(OFFLINE[lang]);
    if (kept) return kept;
    throw error;
  }
}

/** The list for the search and for "near": the same way as the pages. */
async function events(event, { pathname }) {
  try {
    const res = await fetch(event.request);
    if (isGood(res)) {
      const copy = res.clone();
      event.waitUntil(caches.open(bookOf(langOf(pathname))).then((book) => book.put(pathname, copy)).catch(() => {}));
    }
    return res;
  } catch (error) {
    const kept = await find(pathname);
    if (kept) return kept;
    throw error;
  }
}

addEventListener('install', (event) => {
  skipWaiting(); // No page depends on the version before.
  event.waitUntil(
    Promise.all(
      ['en', 'es'].map(async (lang) => {
        const res = await fetch(OFFLINE[lang], { cache: 'no-cache' });
        if (!isGood(res)) throw new Error(`${OFFLINE[lang]} answered ${res.status}`);
        const needs = needsOf(OFFLINE[lang], await res.clone().text());
        await Promise.all(needs.map((path) => fetchFile(path)));
        await (await caches.open(bookOf(lang))).put(OFFLINE[lang], res);
      }),
    ),
  );
});

addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (!NAMES.includes(name)) await caches.delete(name);
      await clients.claim();
    })(),
  );
});

// The first page of a visitor was loaded before this existed: it asks for the first copy.
addEventListener('message', (event) => {
  const lang = event.data?.keep;
  if (!Object.hasOwn(HOME, lang)) return;
  event.waitUntil(
    (async () => {
      if (await find(HOME[lang])) return;
      await keepHome(lang, await fetch(HOME[lang]));
    })().catch(() => {}),
  );
});

addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (request.mode === 'navigate') event.respondWith(page(event, url));
  else if (isFile(url.pathname)) event.respondWith(fetchFile(request));
  else if (Object.values(EVENTS).includes(url.pathname)) event.respondWith(events(event, url));
});
