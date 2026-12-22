// Deixa o app abrir mesmo com internet ruim. Nunca guarda respostas de /api.
const CAIXA = 'painel-2';
const DESENHOS = 'pokemon-1'; // os Pokémon já vistos, para não baixar de novo
const ARQUIVOS = ['/', '/app.css', '/app.js', '/telas.js', '/especies.js', '/bola.png', '/lilita.woff2', '/figtree.woff2', '/icone-192.png', '/manifest.webmanifest'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CAIXA).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CAIXA && k !== DESENHOS).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (/^\/p\/[ns]\/\d{1,4}\.png$/.test(u.pathname)) {
    e.respondWith(caches.open(DESENHOS).then(async (c) => {
      const guardado = await c.match(u.pathname);
      if (guardado) return guardado;
      const r = await fetch(e.request);
      if (r.ok) e.waitUntil(c.put(u.pathname, r.clone()));
      return r;
    }).catch(() => Response.error()));
    return;
  }
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok && ARQUIVOS.includes(u.pathname)) { const copia = r.clone(); e.waitUntil(caches.open(CAIXA).then((c) => c.put(u.pathname, copia))); }
    return r;
  }).catch(async () => (await caches.match(u.pathname)) ?? Response.error()));
});

// Notificações: chegam mesmo com o app fechado.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* sem conteúdo: mostra o aviso genérico */ }
  e.waitUntil(self.registration.showNotification(d.titulo ?? 'Painel de caça', {
    body: d.texto ?? 'Há novidades nas suas contas.', icon: '/icone-192.png', badge: '/sinal.png', lang: 'pt-BR', data: { aba: d.aba ?? 'agora' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const aba = e.notification.data?.aba ?? 'agora';
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async ([aberta]) => {
    if (!aberta) return self.clients.openWindow(`/#${aba}`);
    aberta.postMessage({ aba });
    return aberta.focus();
  }));
});
