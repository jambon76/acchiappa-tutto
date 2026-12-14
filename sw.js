// Service worker: cache-first con fallback alla rete.
// Quando cambi un file del gioco, incrementa VERSIONE (vedi README).
const VERSIONE = 'v5';
const CACHE = 'acchiappa-tutto-' + VERSIONE;

const ESSENZIALI = [
  './',
  './index.html',
  './stile.css',
  './gioco.js',
  './logica.js',
  './logica-corsa.js',
  './corsa.js',
  './rete.js',
  './logica-due.js',
  './due.js',
  './logica-stella.js',
  './stella.js',
  './schermate-due.js',
  './vendor/peerjs.min.js',
  './manifest.webmanifest',
];
// Le immagini sono in cache "se ci sono": se una manca il gioco usa i segnaposto.
const IMMAGINI = [
  './img/personaggio-a.png',
  './img/personaggio-b.png',
  './img/cattivo.png',
  './img/icona-180.png',
  './img/icona-192.png',
  './img/icona-512.png',
];

self.addEventListener('install', (evento) => {
  evento.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // cache:'reload' salta la cache HTTP del browser: si scaricano sempre i file nuovi dalla rete
    await cache.addAll(ESSENZIALI.map((u) => new Request(u, { cache: 'reload' })));
    await Promise.allSettled(IMMAGINI.map((u) => cache.add(new Request(u, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    const nomi = await caches.keys();
    await Promise.all(nomi.filter((n) => n.startsWith('acchiappa-tutto-') && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (evento) => {
  const richiesta = evento.request;
  if (richiesta.method !== 'GET') return;
  // altre origini (es. il servizio di abbinamento di "In due"): il service worker non se ne occupa
  if (new URL(richiesta.url).origin !== self.location.origin) return;
  evento.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const trovata = await cache.match(richiesta, { ignoreSearch: true });
    if (trovata) return trovata;
    try {
      const risposta = await fetch(richiesta);
      if (risposta && risposta.ok && new URL(richiesta.url).origin === self.location.origin) {
        cache.put(richiesta, risposta.clone());
      }
      return risposta;
    } catch (e) {
      if (richiesta.mode === 'navigate') {
        const home = await cache.match('./index.html');
        if (home) return home;
      }
      throw e;
    }
  })());
});
