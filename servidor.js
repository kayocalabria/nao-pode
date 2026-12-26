// Entrega os arquivos do jogo e repassa mensagens das salas. O aparelho principal é quem decide tudo;
// aqui só ficam, em memória, o último placar e quem está conectado.
// shortcut: salas em memória de um processo só; se o servidor reiniciar, o aparelho principal recria a sala sozinho.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const PUBLICO = /^\/(cartas\/[a-z]+\.txt|fontes\/[a-z-]+\.woff2|[a-z0-9-]+\.(html|css|js|svg|png)|manifest\.json)$/;
const MAX_SALAS = 500, MAX_CONVIDADOS = 40, VALIDADE = 60 * 60 * 1000;

export function criarServidor() {
  const salas = new Map(); // codigo -> { chave, estado, host, convidados: Map(resposta, papel), visto }
  const enviar = (res, dados) => res.write(`data: ${JSON.stringify(dados)}\n\n`);
  const lideres = (s) => { const p = [...s.convidados.values()]; return ['0', '1'].map((t) => p.filter((x) => x === t).length); };
  const avisarConvidados = (s) => { for (const c of s.convidados.keys()) enviar(c, { ...s.estado, lideres: lideres(s) }); };
  const avisarPresenca = (s) => { if (s.host) enviar(s.host, { tipo: 'presenca', lideres: lideres(s), total: s.convidados.size }); };
  function encerrar(codigo, s) {
    salas.delete(codigo);
    for (const c of s.convidados.keys()) { enviar(c, { fase: 'encerrada' }); c.end(); }
    s.host?.end();
  }

  async function corpo(req) {
    let t = '';
    for await (const parte of req) { t += parte; if (t.length > 4096) throw new Error('corpo grande demais'); }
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
      return avisarPresenca(s);
    }
    if (s.convidados.size >= MAX_CONVIDADOS) { enviar(res, { fase: 'cheia' }); return res.end(); }
    s.convidados.set(res, busca.get('papel'));
    res.on('close', () => { s.convidados.delete(res); avisarPresenca(s); avisarConvidados(s); });
    avisarPresenca(s);
    avisarConvidados(s);
  }

  async function rotaSala(req, res, codigo, acao, busca) {
    const fim = (status, dados) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(dados && JSON.stringify(dados)); };
    const rota = `${req.method} ${acao ?? ''}`;
    if (rota === 'GET eventos') return eventos(req, res, codigo, busca);
    const chave = req.headers['x-chave'];
    if (rota === 'PUT ') {
      if (!/^[A-Z0-9]{16,64}$/.test(chave ?? '')) return fim(400);
      const estado = await corpo(req);
      let s = salas.get(codigo);
      if (s && s.chave !== chave) return fim(409); // código já usado por outra partida
      if (!s) {
        if (salas.size >= MAX_SALAS) return fim(503);
        salas.set(codigo, s = { chave, host: null, convidados: new Map() });
      }
      s.estado = estado; s.visto = Date.now();
      avisarConvidados(s);
      return fim(200, { rede: enderecoNaRede(req) });
    }
    const s = salas.get(codigo);
    if (!s) return fim(404);
    if (rota === 'DELETE ') {
      if (s.chave !== chave) return fim(403);
      encerrar(codigo, s);
      return fim(204);
    }
    if (rota === 'POST comando') {
      const { tipo, time, numero } = await corpo(req);
      if (!['naopode', 'desfazer'].includes(tipo) || ![0, 1].includes(time) || !Number.isInteger(numero)) return fim(400);
      if (!s.host) return fim(409);
      enviar(s.host, { tipo, time, numero });
      return fim(204);
    }
    fim(405);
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
      const sala = url.pathname.match(/^\/sala\/([A-Z0-9]{4})(?:\/(eventos|comando))?$/);
      if (sala) return await rotaSala(req, res, sala[1], sala[2], url.searchParams);
      if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); return res.end(); }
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
