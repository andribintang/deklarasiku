// Service worker System Approval H2 Bintang Motor.
// - Halaman (navigasi): network-first, fallback ke index.html terakhir (app shell) saat offline.
// - Aset build (/assets/*, ikon): cache-first (nama file sudah ber-hash).
// - API & upload TIDAK pernah di-cache: data approval harus selalu terbaru.
const VERSION = 'bm-v2';
const SHELL = `${VERSION}-shell`;
const ASSETS = `${VERSION}-assets`;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/icons/icon-192.png'])).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/uploads')) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put('/', copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('/').then((r) => r || new Response('Offline', { status: 503 }))),
    );
    return;
  }

  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(ASSETS).then((c) => c.put(req, copy)).catch(() => {});
            }
            return res;
          }),
      ),
    );
  }
});

// ----------------------------------------------------------------- Web Push
// Notifikasi approval saat aplikasi tertutup / HP terkunci. Kalau aplikasi sedang terbuka
// dan dilihat user, cukup beri tahu halaman (popup + suara di dalam aplikasi) agar tidak dobel.
// Di iPhone/Safari notifikasi selalu ditampilkan (Safari mewajibkan setiap push terlihat).
const IS_APPLE = /iphone|ipad|ipod|macintosh/i.test(self.navigator.userAgent) && !/chrome|crios|android/i.test(self.navigator.userAgent);

self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { title: 'Notifikasi', body: e.data ? e.data.text() : '' };
  }
  const title = d.title || 'System Approval';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const visible = list.filter((c) => c.visibilityState === 'visible');
      list.forEach((c) => c.postMessage({ type: 'bm-push', data: d }));
      if (visible.length && !IS_APPLE) return;
      return self.registration.showNotification(title, {
        body: d.body || '',
        icon: '/icons/icon-192.png',
        tag: d.tag || undefined,
        renotify: !!d.tag,
        vibrate: [120, 60, 120],
        data: { link: d.link || '/' },
      });
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const link = (e.notification.data && e.notification.data.link) || '/';
  const target = new URL(link, self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const c = list.find((x) => new URL(x.url).origin === self.location.origin);
      if (c) {
        c.postMessage({ type: 'bm-open', link });
        return c.focus();
      }
      return self.clients.openWindow(target);
    }),
  );
});
