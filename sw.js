// Service worker: zapisuje pliki aplikacji, żeby planer działał offline.
// Strategia „najpierw sieć, potem pamięć podręczna” – po wdrożeniu nowej wersji użytkownik dostaje świeże pliki,
// a bez internetu aplikacja korzysta z kopii.
const WERSJA = 'planer-v1';
const PLIKI = [
  './',
  'index.html',
  'css/style.css',
  'js/app.js',
  'js/planer.js',
  'js/zakupy.js',
  'js/przepisy.js',
  'js/jednostki.js',
  'data/przepisy.json',
  'manifest.json',
  'icons/ikona.svg',
  'icons/ikona-192.png',
  'icons/ikona-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(WERSJA).then((c) => c.addAll(PLIKI)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((klucze) => Promise.all(klucze.filter((k) => k !== WERSJA).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const wlasne = url.origin === self.location.origin;
  const czcionki = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!wlasne && !czcionki) return;

  if (czcionki) {
    // czcionki się nie zmieniają: najpierw pamięć podręczna
    e.respondWith(
      caches.match(req).then((z) => z || fetch(req).then((odp) => {
        const kopia = odp.clone();
        caches.open(WERSJA).then((c) => c.put(req, kopia));
        return odp;
      })),
    );
    return;
  }

  e.respondWith(
    fetch(req)
      .then((odp) => {
        if (odp.ok) {
          const kopia = odp.clone();
          caches.open(WERSJA).then((c) => c.put(req, kopia));
        }
        return odp;
      })
      .catch(() => caches.match(req, { ignoreSearch: true })
        .then((z) => z || (req.mode === 'navigate' ? caches.match('index.html') : undefined))
        .then((z) => z || new Response('Brak połączenia', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }))),
  );
});
