// Bump VERSION whenever you upload new app files, so phones pick up the update.
const VERSION = 'sb-v6.0.1';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'config.js', 'manifest.json', 'icon-192.png', 'icon-512.png', 'badge-96.png', 'kiosk.html', 'kiosk.js', 'kiosk.webmanifest'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // API calls go straight to the network
  e.respondWith(
    fetch(e.request).then(r => {
      const copy = r.clone();
      caches.open(VERSION).then(c => c.put(e.request, copy));
      return r;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});

// ---------- Attendance reminders ----------
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: 'StaffBook', body: e.data ? e.data.text() : '' }; }
  const opts = {
    body: d.body || '',
    icon: 'icon-192.png',
    badge: 'badge-96.png',
    tag: d.tag || 'sb',
    renotify: true,
    requireInteraction: !!d.btn,
    vibrate: [200, 100, 200],
    data: { url: d.url || './#/home', skipKey: d.skipKey || '', api: d.api || '' }
  };
  if (d.btn) opts.actions = [{ action: 'skip', title: 'Skip' }, { action: 'open', title: d.btn }];
  e.waitUntil(self.registration.showNotification(d.title || 'StaffBook', opts));
});

self.addEventListener('notificationclick', e => {
  const n = e.notification;
  const data = n.data || {};
  n.close();
  if (e.action === 'skip') {
    if (data.api && data.skipKey) {
      e.waitUntil(fetch(data.api, { method: 'POST', mode: 'no-cors', body: JSON.stringify({ action: 'pushSkip', key: data.skipKey }) }).catch(() => { }));
    }
    return;
  }
  const target = new URL(data.url || './#/home', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) {
      if (c.url.indexOf(self.registration.scope) === 0 && 'focus' in c) { c.navigate(target).catch(() => { }); return c.focus(); }
    }
    return self.clients.openWindow(target);
  }));
});
