import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { criarServidor } from '../servidor.js';
import { qr } from '../qr.js';

const CHAVE = 'CHAVEDETESTE1234', servidor = criarServidor();
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${servidor.address().port}`;
test.after(() => { servidor.close(); servidor.closeAllConnections(); });

const publicar = (codigo, estado, chave = CHAVE) => fetch(`${base}/sala/${codigo}`, { method: 'PUT', headers: { 'x-chave': chave }, body: JSON.stringify(estado) });
const comando = (codigo, c) => fetch(`${base}/sala/${codigo}/comando`, { method: 'POST', body: JSON.stringify(c) });
async function ouvir(codigo, busca) {
  const r = await fetch(`${base}/sala/${codigo}/eventos?${busca}`), leitor = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let sobra = '';
  return {
    fechar: () => leitor.cancel(),
    async ate(condicao) {
      for (;;) {
        let i;
        while ((i = sobra.indexOf('\n\n')) >= 0) {
          const bloco = sobra.slice(0, i); sobra = sobra.slice(i + 2);
          if (!bloco.startsWith('data: ')) continue;
          const m = JSON.parse(bloco.slice(6));
          if (condicao(m)) return m;
        }
        const { value, done } = await leitor.read();
        if (done) throw new Error('conexão encerrada');
        sobra += value;
      }
    },
  };
}

test('toque do líder chega ao aparelho principal e o placar chega aos convidados', { timeout: 5000 }, async () => {
  assert.equal((await publicar('AB23', { fase: 'jogo', pontos: [0, 0] })).status, 200);
  assert.equal((await comando('AB23', { tipo: 'naopode', time: 1, numero: 7 })).status, 409); // host ainda fora
  const host = await ouvir('AB23', `chave=${CHAVE}`), lider = await ouvir('AB23', 'papel=1'), outro = await ouvir('AB23', 'papel=ver');
  assert.deepEqual((await host.ate((m) => m.total === 2)).lideres, [0, 1]);
  assert.equal((await comando('AB23', { tipo: 'naopode', time: 1, numero: 7 })).status, 204);
  assert.deepEqual(await host.ate((m) => m.tipo === 'naopode'), { tipo: 'naopode', time: 1, numero: 7 });
  await publicar('AB23', { fase: 'jogo', pontos: [0, 1] });
  for (const c of [lider, outro]) assert.deepEqual((await c.ate((m) => m.pontos[1] === 1)).lideres, [0, 1]);
  await lider.fechar();
  assert.deepEqual((await host.ate((m) => m.total === 1)).lideres, [0, 0]);
  const apagar = (chave) => fetch(`${base}/sala/AB23`, { method: 'DELETE', headers: { 'x-chave': chave } });
  assert.equal((await apagar('OUTRACHAVE123456')).status, 403);
  assert.equal((await apagar(CHAVE)).status, 204);
  assert.equal((await outro.ate((m) => m.fase === 'encerrada')).fase, 'encerrada');
});

test('sala recusa chave errada, corpo grande e comando inválido', { timeout: 5000 }, async () => {
  await publicar('CD45', { fase: 'espera' });
  assert.equal((await publicar('CD45', {}, 'OUTRACHAVE123456')).status, 409);
  assert.equal((await publicar('EF67', {}, 'curta')).status, 400);
  assert.equal((await publicar('CD45', { x: 'a'.repeat(5000) })).status, 400);
  assert.equal((await publicar('CD45', null)).status, 400);
  assert.equal((await comando('CD45', { tipo: 'outro', time: 0, numero: 1 })).status, 400);
  assert.equal((await comando('ZZ99', { tipo: 'naopode', time: 0, numero: 1 })).status, 404);
  for (const [codigo, busca] of [['CD45', 'chave=ERRADA'], ['ZZ99', 'papel=0']]) assert.equal((await (await ouvir(codigo, busca)).ate(() => true)).fase, 'inexistente');
});

test('servidor entrega o jogo e esconde o resto', async () => {
  for (const c of ['/', '/entrar.html?sala=AB23', '/cartas/geral.txt', '/fontes/overpass-latin.woff2', '/manifest.json']) assert.equal((await fetch(base + c)).status, 200, c);
  for (const c of ['/servidor.js', '/package.json', '/.git/config', '/dev/testar.sh', '/README.md', '/cartas/%2e%2e%2fpackage.json']) assert.equal((await fetch(base + c)).status, 404, c);
  const { headers } = await fetch(base);
  assert.equal((await fetch(base, { headers: { 'if-none-match': headers.get('etag') } })).status, 304);
});

// Matriz conferida com o leitor de QR Code do macOS; se o resumo mudar, o código pode ter ficado ilegível.
test('QR Code não mudou', () => {
  const m = qr('https://nao-pode.onrender.com/entrar.html?sala=B2CD');
  assert.equal(m.length, 29);
  assert.equal(createHash('sha256').update(m.map((l) => l.map(Number).join('')).join('\n')).digest('hex').slice(0, 16), '7b85ae18f78b2eaf');
});
