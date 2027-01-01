// Funciona sem internet: responde do cache e atualiza por trás para a próxima abertura.
const CACHE = 'nao-pode-21';
const ARQUIVOS = ['./', 'estilo.css', 'app.js', 'jogo.js', 'sala.js', 'qr.js', 'alerta.js', 'carta.js', 'janelas.js', 'endereco.js', 'papeis.js', 'espera.js', 'leitor.js', 'som.js', 'entrar.html', 'entrar.js', 'manifest.json', 'icone.svg', 'icone-192.png', 'icone-512.png',
  'fontes/overpass-latin.woff2', ...['geral', 'nostalgia', 'futebol', 'geek', 'biblia', 'extremo', 'maiores'].map((t) => `cartas/${t}.txt`)];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((nomes) => Promise.all(nomes.filter((n) => n.startsWith('nao-pode-') && n !== CACHE).map((n) => caches.delete(n))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const { origin, pathname } = new URL(e.request.url);
  if (e.request.method !== 'GET' || origin !== location.origin || pathname.startsWith('/sala/')) return; // a sala só existe com internet
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const salvo = await c.match(e.request, { ignoreSearch: true });
    const rede = fetch(e.request).then((r) => { if (r.ok) c.put(origin + pathname, r.clone()); return r; });
    if (salvo) { e.waitUntil(rede.catch(() => {})); return salvo; }
    return rede;
  }));
});
