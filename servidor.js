// Entrega os arquivos do jogo e repassa mensagens das salas. O aparelho principal é quem decide tudo;
// aqui só ficam, em memória, o último placar, quem está na sala e quem fiscaliza por cada time (o juiz, no código).
// shortcut: salas em memória de um processo só; se o servidor reiniciar, o aparelho principal recria a sala sozinho.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { menorTime, NOME_MAX } from './jogo.js';

const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const PUBLICO = /^\/(cartas\/[a-z]+\.txt|fontes\/[a-z-]+\.woff2|[a-z0-9-]+\.(html|css|js|svg|png)|manifest\.json)$/;
const COMANDOS = { juiz: ['naopode', 'desfazer', 'pular', 'negar', 'trocar'], dicador: ['comecar', 'acertou', 'naopode', 'pular', 'desfazer', 'pausar', 'continuar'] };
// Número público de cada celular: sai do id, para continuar o mesmo se a conexão cair ou o servidor reiniciar.
const numeroDe = (id) => createHash('sha256').update(id).digest().readUIntBE(0, 6);
const MAX_SALAS = 500, MAX_CONVIDADOS = 60, VALIDADE = 60 * 60 * 1000, TOLERANCIA = 8000;

// Com SITE, este servidor cuida só da sala: o jogo está em outro endereço e quem abrir o antigo é levado para lá.
// Quem já tinha o jogo salvo no aparelho abriria a cópia antiga para sempre; este sw.js apaga a cópia e recarrega.
const DESPEDIDA = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((n) => Promise.all(n.map((x) => caches.delete(x))))
  .then(() => self.registration.unregister()).then(() => self.clients.matchAll({ type: 'window' })).then((c) => c.forEach((x) => x.navigate(x.url)))));`;

export function criarServidor(SITE = process.env.SITE, tolerancia = TOLERANCIA) {
  // codigo -> { chave, estado, host, visto, convidados: Map(resposta, id), pessoas: Map(id, { n, nome, time }), juizes: [id, id],
  //   postos: [bool, bool] diz se o posto foi preenchido sozinho (quem o tinha pode retomar),
  //   sorteados: Map(id, { nome, time }) } guarda o time de quem apagou a tela, para o sorteio seguinte continuar equilibrado.
  // O id é o segredo de cada celular; para os outros só vai o número n.
  const salas = new Map();
  const enviar = (res, dados) => res.write(`data: ${JSON.stringify(dados)}\n\n`);
  const naSala = (s, id) => [...s.convidados.values()].includes(id);
  const juizes = (s) => s.juizes.map((id) => { const p = s.pessoas.get(id); return p ? { n: p.n, nome: p.nome, presente: naSala(s, id) } : null; });
  const daDicas = (s, p) => p.n === s.estado.dicador && p.time === s.estado.time;
  const presentes = (s) => [...s.pessoas].filter(([id]) => naSala(s, id)).map(([, p]) => p);
  // Quem entra primeiro fiscaliza pelo time; se cair, o posto passa sozinho. No time de quem joga com o aparelho principal, vago é dele.
  function preencher(s) {
    let mudou = false;
    for (const t of [0, 1]) {
      const atual = s.juizes[t];
      if (atual && naSala(s, atual)) continue;
      const [novo] = [...s.pessoas].find(([id, p]) => p.time === t && naSala(s, id)) ?? [];
      if (s.estado.principal?.time === t) { if (!atual) continue; s.juizes[t] = null; } else if (novo) { s.juizes[t] = novo; s.postos[t] = true; } else continue;
      if (atual) s.pessoas.delete(atual);
      mudou = true;
    }
    return mudou;
  }
  const vago = (s) => s.juizes.some((id) => !id);
  function sortearTime(s) {
    const lista = Array.isArray(s.estado.lista) ? s.estado.lista : [], naLista = new Set(lista.map((l) => l?.nome));
    const todos = [...lista, ...[...s.sorteados.values(), s.estado.principal].filter((p) => p && !naLista.has(p.nome))];
    return menorTime([0, 1].map((t) => todos.filter((p) => p?.time === t).length));
  }
  function avisarConvidados(s) {
    const { carta, ...aberto } = s.estado, fiscal = aberto.fase === 'jogo' ? s.juizes[1 - aberto.time] : null;
    const comum = { ...aberto, juizes: juizes(s), pessoas: presentes(s) };
    for (const [c, id] of s.convidados) {
      const p = s.pessoas.get(id), ve = p && (id === fiscal || (aberto.fase === 'jogo' && daDicas(s, p))); // a carta só vai para quem dá as dicas e para quem fiscaliza
      enviar(c, { ...comum, eu: p?.n ?? null, carta: ve ? carta : undefined });
    }
  }
  function avisarTodos(s) {
    if (vago(s)) preencher(s);
    avisarConvidados(s);
    if (s.host) enviar(s.host, { tipo: 'presenca', juizes: juizes(s), pessoas: presentes(s), total: new Set(s.convidados.values()).size });
  }
  function encerrar(codigo, s) {
    salas.delete(codigo);
    for (const c of s.convidados.keys()) { enviar(c, { fase: 'encerrada' }); c.end(); }
    s.host?.end();
  }

  async function corpo(req, maximo = 4096) {
    let t = '';
    for await (const parte of req) { t += parte; if (t.length > maximo) throw new Error('corpo grande demais'); }
    const d = JSON.parse(t);
    if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('corpo inválido');
    return d;
  }

  function eventos(req, res, codigo, busca) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    res.write('retry: 2000\n\n');
    const s = salas.get(codigo), chave = busca.get('chave');
    if (!s || (chave !== null && chave !== s.chave)) { enviar(res, { fase: 'inexistente', tipo: 'inexistente' }); return res.end(); }
    if (chave !== null) {
      s.host?.end();
      s.host = res;
      res.on('close', () => { if (s.host === res) s.host = null; });
      return avisarTodos(s);
    }
    if (s.convidados.size >= MAX_CONVIDADOS) { enviar(res, { fase: 'cheia' }); return res.end(); }
    const id = busca.get('id');
    s.convidados.set(res, id);
    res.on('close', () => {
      s.convidados.delete(res);
      // Quem sai some da lista; o juiz fica guardado, para voltar ao posto se só a tela apagou.
      if (!naSala(s, id) && !s.juizes.includes(id)) s.pessoas.delete(id);
      avisarTodos(s);
      // A tela pode só ter apagado: espera um pouco antes de passar o posto.
      if (s.juizes.includes(id)) setTimeout(() => { if (salas.get(codigo) === s && preencher(s)) avisarTodos(s); }, tolerancia).unref();
    });
    avisarTodos(s);
  }

  async function rotaSala(req, res, codigo, acao, busca) {
    const fim = (status, dados) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(dados && JSON.stringify(dados)); };
    const rota = `${req.method} ${acao ?? ''}`;
    if (rota === 'GET eventos') return eventos(req, res, codigo, busca);
    const chave = req.headers['x-chave'];
    if (rota === 'PUT ') {
      if (!/^[A-Z0-9]{16,64}$/.test(chave ?? '')) return fim(400);
      const estado = await corpo(req, 65_536); // no fim da rodada vai a lista de palavras jogadas
      let s = salas.get(codigo);
      if (s && s.chave !== chave) return fim(409); // código já usado por outra partida
      if (!s) {
        if (salas.size >= MAX_SALAS) return fim(503);
        salas.set(codigo, s = { chave, host: null, convidados: new Map(), pessoas: new Map(), juizes: [null, null], postos: [false, false], sorteados: new Map() });
      }
      s.estado = estado; s.visto = Date.now();
      if (vago(s) && preencher(s)) avisarTodos(s); else avisarConvidados(s);
      return fim(200, { rede: enderecoNaRede(req) });
    }
    const s = salas.get(codigo);
    if (!s) return fim(404);
    if (rota === 'DELETE ') {
      if (s.chave !== chave) return fim(403);
      encerrar(codigo, s);
      return fim(204);
    }
    if (req.method !== 'POST') return fim(405);
    if (acao === 'times') { // o aparelho principal sorteou de novo quem já está na sala
      if (s.chave !== chave) return fim(403);
      const { times } = await corpo(req);
      if (!Array.isArray(times)) return fim(400);
      const novo = new Map(times.filter((x) => Array.isArray(x) && [0, 1].includes(x[1])));
      for (const [id, p] of s.pessoas) if (novo.has(p.n)) { p.time = novo.get(p.n); s.sorteados.set(id, { nome: p.nome, time: p.time }); }
      s.juizes = s.juizes.map((id, t) => (s.pessoas.get(id)?.time === t ? id : null));
      avisarTodos(s);
      return fim(204);
    }
    const pedido = await corpo(req), { id } = pedido;
    if (acao === 'juiz' && chave !== undefined) { // o aparelho principal troca quem fiscaliza, de qualquer time
      if (s.chave !== chave) return fim(403);
      return fim(passarPosto(s, pedido.time, pedido.para));
    }
    if (typeof id !== 'string' || !naSala(s, id)) return fim(403);
    if (acao === 'entrar') {
      const { nome, juiz } = pedido;
      let { time } = pedido;
      if (time === null) { s.pessoas.delete(id); s.sorteados.delete(id); s.juizes = s.juizes.map((j) => (j === id ? null : j)); avisarTodos(s); return fim(204); }
      if (![0, 1, 'sorteio'].includes(time) || typeof nome !== 'string' || !nome.trim()) return fim(400);
      if (time === 'sorteio') time = s.sorteados.get(id)?.time ?? sortearTime(s);
      if (s.juizes[1 - time] === id) s.juizes[1 - time] = null;
      const p = { n: numeroDe(id), nome: nome.trim().slice(0, NOME_MAX), time };
      s.pessoas.set(id, p);
      s.sorteados.set(id, { nome: p.nome, time });
      if (s.sorteados.size > 200) s.sorteados.delete(s.sorteados.keys().next().value);
      if (juiz === true && (!s.juizes[time] || s.postos[time])) { s.juizes[time] = id; s.postos[time] = false; } // caiu ou o servidor reiniciou: retoma o posto
      avisarTodos(s);
      return fim(204);
    }
    const pessoa = s.pessoas.get(id);
    if (!pessoa) return fim(403);
    const { time } = pessoa, atual = s.juizes[time];
    if (acao === 'juiz') { // antes da rodada, qualquer um do time troca; durante, só quem fiscaliza, para ninguém tomar o botão no meio da jogada
      if (atual !== id && ['jogo', 'pausa'].includes(s.estado.fase)) return fim(403);
      return fim(passarPosto(s, time, pedido.para));
    }
    const { tipo, numero, para, carta, res: resultado } = pedido;
    if (tipo === 'dicador' ? para !== null && !Number.isInteger(para) : ![...COMANDOS.juiz, ...COMANDOS.dicador].includes(tipo)) return fim(400);
    if (!Number.isInteger(numero)) return fim(400);
    if (tipo === 'trocar' && (!Number.isInteger(carta) || !['acertou', 'naopode', 'pulou'].includes(resultado))) return fim(400);
    // Qualquer um do time escolhe quem dá as dicas; o resto é só do dicador da vez ou do juiz.
    if (tipo !== 'dicador' && !(daDicas(s, pessoa) ? COMANDOS.dicador : atual === id ? COMANDOS.juiz : []).includes(tipo)) return fim(403);
    if (!s.host) return fim(409);
    enviar(s.host, { tipo, time, numero, n: pessoa.n, para, ...(tipo === 'trocar' && { carta, res: resultado }) });
    fim(204);
  }

  /** para: número de alguém do time, ou null para quem joga com o aparelho principal. Devolve o status da resposta. */
  function passarPosto(s, time, para) {
    const [novo] = [...s.pessoas].find(([id, p]) => p.n === para && p.time === time && naSala(s, id)) ?? [];
    if (para === null ? s.estado.principal?.time !== time : !novo) return 404;
    s.juizes[time] = novo ?? null;
    s.postos[time] = false;
    avisarTodos(s);
    return 204;
  }

  async function arquivo(req, res, caminho) {
    if (caminho === '/') caminho = '/index.html';
    if (!PUBLICO.test(caminho) || caminho === '/servidor.js') { res.writeHead(404); return res.end('Não encontrado'); }
    const url = new URL(`.${caminho}`, import.meta.url);
    const info = await stat(url).catch(() => null);
    if (!info) { res.writeHead(404); return res.end('Não encontrado'); }
    const cabecalho = { 'Content-Type': TIPOS[extname(caminho)], 'Cache-Control': 'no-cache', ETag: `"${info.size}-${info.mtimeMs}"`, 'X-Content-Type-Options': 'nosniff' };
    if (req.headers['if-none-match'] === cabecalho.ETag) { res.writeHead(304, cabecalho); return res.end(); }
    const dados = await readFile(url);
    res.writeHead(200, cabecalho);
    res.end(req.method === 'HEAD' ? undefined : dados);
  }

  const servidor = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      if (SITE) {
        res.setHeader('Access-Control-Allow-Origin', SITE);
        if (req.method === 'OPTIONS') {
          res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE', 'Access-Control-Allow-Headers': 'x-chave', 'Access-Control-Max-Age': '7200' });
          return res.end();
        }
      }
      const sala = url.pathname.match(/^\/sala\/([A-Z0-9]{4})(?:\/(eventos|entrar|juiz|times|comando))?$/);
      if (sala) return await rotaSala(req, res, sala[1], sala[2], url.searchParams);
      if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); return res.end(); }
      if (url.pathname === '/acordar') { res.writeHead(204, { 'Cache-Control': 'no-store' }); return res.end(); }
      if (SITE && url.pathname === '/sw.js') { res.writeHead(200, { 'Content-Type': TIPOS['.js'], 'Cache-Control': 'no-cache' }); return res.end(DESPEDIDA); }
      if (SITE) { res.writeHead(301, { Location: `${SITE}${url.pathname}${url.search}`, 'Cache-Control': 'no-cache' }); return res.end(); }
      await arquivo(req, res, url.pathname);
    } catch {
      if (!res.headersSent) res.writeHead(400);
      res.end();
    }
  });
  const ronda = setInterval(() => {
    for (const [codigo, s] of salas) {
      if (Date.now() - s.visto > VALIDADE) { encerrar(codigo, s); continue; }
      for (const r of [s.host, ...s.convidados.keys()]) r?.write(':\n\n'); // mantém a conexão viva e revela quem caiu
    }
  }, 25_000);
  servidor.on('close', () => clearInterval(ronda));
  return servidor;
}

// Quem abre o jogo em "localhost" precisa de um QR Code com o endereço do computador no Wi-Fi.
function enderecoNaRede(req) {
  const [, nome, porta = ''] = (req.headers.host ?? '').match(/^(.*?)(:\d+)?$/) ?? [];
  if (!['localhost', '127.0.0.1'].includes(nome)) return null;
  const redes = Object.entries(networkInterfaces()).filter(([n]) => /^(en|eth|wl|Wi-Fi|Ethernet)/i.test(n)).flatMap(([, r]) => r);
  const ip = redes.find((r) => r.family === 'IPv4' && !r.internal && !r.address.startsWith('169.254.'))?.address;
  return ip ? `http://${ip}${porta}` : null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const porta = process.env.PORT || 4173;
  criarServidor().listen(porta, () => console.log(`Não Pode em http://localhost:${porta}`));
}
