import { request } from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { connect } from 'node:net';
import { criarServidor } from '../servidor.js';
import { qr } from '../qr.js';

const CHAVE = 'CHAVEDETESTE1234', servidor = criarServidor(undefined, 100);
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${servidor.address().port}`;
test.after(() => { servidor.close(); servidor.closeAllConnections(); });

const publicar = (codigo, estado, chave = CHAVE) => fetch(`${base}/sala/${codigo}`, { method: 'PUT', headers: { 'x-chave': chave }, body: JSON.stringify(estado) });
const pedirPasse = (codigo, { chave, id }, b = base) => fetch(`${b}/sala/${codigo}/passe`, { method: 'POST', headers: chave ? { 'x-chave': chave } : {}, body: JSON.stringify({ id }) });
async function ouvir(codigo, quem, b = base) {
  const { passe } = await (await pedirPasse(codigo, Object.fromEntries(new URLSearchParams(quem)), b)).json();
  const r = await fetch(`${b}/sala/${codigo}/eventos?passe=${passe}`), leitor = r.body.pipeThrough(new TextDecoderStream()).getReader();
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

const pedir = (codigo, acao, dados) => fetch(`${base}/sala/${codigo}/${acao}`, { method: 'POST', body: JSON.stringify(dados) }).then((r) => r.status);
const num = (id) => createHash('sha256').update(id).digest().readUIntBE(0, 6); // o número público não muda se a pessoa sair e voltar
async function participar(codigo, id, nome, time, juiz) {
  const c = await ouvir(codigo, `id=${id}`);
  await c.ate((m) => m.fase);
  assert.equal(await pedir(codigo, 'entrar', { id, nome, time, juiz }), 204);
  return c;
}

test('juiz marca, passa o posto a um colega e o placar chega a todos', { timeout: 5000 }, async () => {
  assert.equal((await publicar('AB23', { fase: 'jogo', pontos: [0, 0] })).status, 200);
  const ana = await participar('AB23', 'ana', 'Ana', 1), bia = await participar('AB23', 'bia', 'Bia', 1), caio = await participar('AB23', 'caio', 'Caio', 0);
  assert.equal(await pedir('AB23', 'juiz', { id: 'ana', para: num('ana') }), 204);
  assert.equal(await pedir('AB23', 'comando', { id: 'ana', tipo: 'naopode', numero: 7 }), 409); // aparelho principal ainda fora
  const host = await ouvir('AB23', `chave=${CHAVE}`);
  assert.deepEqual((await host.ate((m) => m.total === 3)).juizes, [{ n: num('caio'), nome: 'Caio', presente: true }, { n: num('ana'), nome: 'Ana', presente: true }]);
  assert.equal(await pedir('AB23', 'comando', { id: 'ana', tipo: 'naopode', numero: 7 }), 204);
  assert.deepEqual(await host.ate((m) => m.tipo === 'naopode'), { tipo: 'naopode', time: 1, numero: 7, n: num('ana') });
  await publicar('AB23', { fase: 'jogo', pontos: [0, 1] });
  for (const c of [ana, bia, caio]) await c.ate((m) => m.pontos[1] === 1);

  assert.equal(await pedir('AB23', 'juiz', { id: 'bia', para: num('bia') }), 403); // durante a rodada, só quem fiscaliza passa o posto
  assert.equal(await pedir('AB23', 'juiz', { id: 'ana', para: num('caio') }), 404); // Caio é do outro time
  assert.equal(await pedir('AB23', 'juiz', { id: 'ana', para: num('bia') }), 204);
  const m = await caio.ate((x) => x.juizes[1]?.nome === 'Bia');
  assert.equal(m.eu, num('caio'));
  assert.ok(!JSON.stringify(m).includes('"bia"')); // o id é segredo
  assert.equal(await pedir('AB23', 'comando', { id: 'ana', tipo: 'naopode', numero: 8 }), 403);
  assert.equal(await pedir('AB23', 'comando', { id: 'bia', tipo: 'naopode', numero: 8 }), 204);

  await bia.fechar(); // quem fiscalizava caiu: espera um pouco e o posto passa sozinho
  await ana.ate((x) => x.juizes[1]?.nome === 'Bia' && !x.juizes[1].presente);
  await host.ate((x) => x.juizes?.[1]?.nome === 'Ana');
  const volta = await participar('AB23', 'bia', 'Bia', 1, true); // voltou: retoma, porque Ana só cobria
  await volta.ate((x) => x.juizes[1]?.nome === 'Bia');

  const apagar = (chave) => fetch(`${base}/sala/AB23`, { method: 'DELETE', headers: { 'x-chave': chave } });
  assert.equal((await apagar('OUTRACHAVE123456')).status, 403);
  assert.equal((await apagar(CHAVE)).status, 204);
  await caio.ate((x) => x.fase === 'encerrada');
});

test('a carta só chega ao juiz do time adversário, e só durante a rodada', { timeout: 5000 }, async () => {
  const carta = { resposta: 'Sol', proibidas: ['luz', 'dia', 'calor', 'praia', 'verão'] };
  await publicar('JK23', { fase: 'jogo', time: 0, vez: 1, carta });
  const ana = await participar('JK23', 'ana', 'Ana', 1, true), bia = await participar('JK23', 'bia', 'Bia', 1), caio = await participar('JK23', 'caio', 'Caio', 0, true);
  const soVendo = await ouvir('JK23', 'id=visita');
  const conferir = async (vez, quemVe) => {
    for (const [nome, c] of Object.entries({ ana, bia, caio, soVendo })) assert.deepEqual((await c.ate((m) => m.vez === vez)).carta, nome === quemVe ? carta : undefined, `${nome}, vez ${vez}`);
  };
  await publicar('JK23', { fase: 'jogo', time: 0, vez: 2, carta });
  await conferir(2, 'ana');
  await publicar('JK23', { fase: 'jogo', time: 1, vez: 3, carta });
  await conferir(3, 'caio');
  await publicar('JK23', { fase: 'pausa', time: 0, vez: 4, carta });
  await conferir(4, null);
  await publicar('JK23', { fase: 'jogo', time: 0, vez: 5, carta });
  await conferir(5, 'ana');
  assert.equal(await pedir('JK23', 'juiz', { id: 'ana', para: num('bia') }), 204); // a carta acompanha o posto
  assert.deepEqual((await bia.ate((m) => m.juizes[1]?.nome === 'Bia')).carta, carta);
  assert.equal((await ana.ate((m) => m.juizes[1]?.nome === 'Bia')).carta, undefined);
});

test('pedido para pular chega ao juiz e a resposta volta ao aparelho principal', { timeout: 5000 }, async () => {
  await publicar('LM23', { fase: 'jogo', time: 0, numero: 4 });
  const ana = await participar('LM23', 'ana', 'Ana', 1, true);
  await participar('LM23', 'bia', 'Bia', 1);
  const host = await ouvir('LM23', `chave=${CHAVE}`);
  await publicar('LM23', { fase: 'jogo', time: 0, numero: 4, pedido: true });
  assert.equal((await ana.ate((m) => m.pedido)).numero, 4);
  assert.equal(await pedir('LM23', 'comando', { id: 'bia', tipo: 'pular', numero: 4 }), 403); // só o juiz responde
  for (const tipo of ['negar', 'pular']) {
    assert.equal(await pedir('LM23', 'comando', { id: 'ana', tipo, numero: 4 }), 204);
    assert.deepEqual(await host.ate((m) => m.tipo === tipo), { tipo, time: 1, numero: 4, n: num('ana') });
  }
});

test('a carta e os botões vão para o dicador da vez, e só ele comanda a rodada', { timeout: 5000 }, async () => {
  const carta = { resposta: 'Sol', proibidas: ['luz', 'dia', 'calor', 'praia', 'verão'] };
  await publicar('NP23', { fase: 'passar', time: 1, vez: 1, carta, dicador: num('bia') });
  const ana = await participar('NP23', 'ana', 'Ana', 1), bia = await participar('NP23', 'bia', 'Bia', 1), caio = await participar('NP23', 'caio', 'Caio', 0);
  const host = await ouvir('NP23', `chave=${CHAVE}`);
  assert.deepEqual((await host.ate((m) => m.pessoas?.length === 3)).pessoas.map((p) => p.nome), ['Ana', 'Bia', 'Caio']);
  const conferir = async (vez, ...quemVe) => {
    for (const [nome, c] of Object.entries({ ana, bia, caio })) assert.deepEqual((await c.ate((m) => m.vez === vez)).carta, quemVe.includes(nome) ? carta : undefined, `${nome}, vez ${vez}`);
  };
  await conferir(1); // antes de começar ninguém vê
  assert.equal(await pedir('NP23', 'comando', { id: 'ana', tipo: 'comecar', numero: 1 }), 403);
  assert.equal(await pedir('NP23', 'comando', { id: 'ana', tipo: 'dicador', numero: 1, para: 'x' }), 400);
  assert.equal(await pedir('NP23', 'comando', { id: 'ana', tipo: 'dicador', numero: 1, para: num('ana') }), 204);
  assert.equal((await host.ate((m) => m.tipo === 'dicador')).para, num('ana'));
  assert.equal(await pedir('NP23', 'comando', { id: 'bia', tipo: 'comecar', numero: 1 }), 204);
  await publicar('NP23', { fase: 'jogo', time: 1, vez: 2, carta, dicador: num('bia') });
  await conferir(2, 'bia', 'caio'); // Caio foi o primeiro do outro time: fiscaliza
  assert.equal(await pedir('NP23', 'comando', { id: 'bia', tipo: 'acertou', numero: 1 }), 204);
  assert.deepEqual(await host.ate((m) => m.tipo === 'acertou'), { tipo: 'acertou', time: 1, numero: 1, n: num('bia') });
  for (const id of ['ana', 'caio']) assert.equal(await pedir('NP23', 'comando', { id, tipo: 'acertou', numero: 1 }), 403);
  await publicar('NP23', { fase: 'jogo', time: 0, vez: 3, carta, dicador: num('bia') }); // vez do outro time: a dicadora anterior não vê
  await conferir(3, 'ana');
});

test('juiz devolve o posto a quem joga no aparelho principal do mesmo time', { timeout: 5000 }, async () => {
  const principal = { nome: 'Edu', time: 1 };
  await publicar('QR23', { fase: 'espera', principal });
  const ana = await participar('QR23', 'ana', 'Ana', 1, true), bia = await participar('QR23', 'bia', 'Bia', 1);
  await participar('QR23', 'caio', 'Caio', 0, true);
  assert.deepEqual((await bia.ate((m) => m.juizes[1])).principal, principal);
  assert.equal(await pedir('QR23', 'juiz', { id: 'caio', para: null }), 404); // Edu é do outro time
  assert.equal(await pedir('QR23', 'juiz', { id: 'ana', para: null }), 204);
  assert.equal((await ana.ate((m) => m.juizes[1] === null)).juizes[0].nome, 'Caio');
});

test('o posto começa com quem entra primeiro, e antes da rodada o time ou o aparelho principal trocam', { timeout: 5000 }, async () => {
  await publicar('TV23', { fase: 'passar', time: 0, principal: { nome: 'Edu', time: 0 } });
  const ana = await participar('TV23', 'ana', 'Ana', 1);
  await participar('TV23', 'bia', 'Bia', 1);
  await participar('TV23', 'caio', 'Caio', 0);
  assert.deepEqual((await ana.ate((m) => m.pessoas.length === 3)).juizes.map((j) => j?.nome), [undefined, 'Ana']); // no time do Edu, é ele
  const principal = (time, para, chave = CHAVE) => fetch(`${base}/sala/TV23/juiz`, { method: 'POST', headers: { 'x-chave': chave }, body: JSON.stringify({ time, para }) }).then((r) => r.status);
  assert.equal(await pedir('TV23', 'juiz', { id: 'caio', para: num('bia') }), 404); // Bia é do outro time
  assert.equal(await pedir('TV23', 'juiz', { id: 'bia', para: num('bia') }), 204);
  await ana.ate((m) => m.juizes[1]?.nome === 'Bia');
  assert.equal(await principal(1, num('ana'), 'OUTRACHAVE123456'), 403);
  assert.equal(await principal(1, null), 404);
  assert.equal(await principal(1, num('ana')), 204);
  assert.equal(await principal(0, num('caio')), 204);
  await ana.ate((m) => m.juizes[1]?.nome === 'Ana' && m.juizes[0]?.nome === 'Caio');
  assert.equal(await principal(0, null), 204);
  await ana.ate((m) => m.juizes[0] === null);
});

test('histórico chega aos times e só o juiz pede troca de resultado', { timeout: 5000 }, async () => {
  const historico = { time: 0, cartas: Array.from({ length: 80 }, () => ({ resposta: 'Sol', proibidas: ['luz', 'dia', 'calor', 'praia', 'verão'], res: 'pulou' })) };
  assert.equal((await publicar('ST23', { fase: 'resumo', time: 0, numero: 9, historico })).status, 200); // passa dos 4 KB dos outros pedidos
  const ana = await participar('ST23', 'ana', 'Ana', 0, true);
  await participar('ST23', 'bia', 'Bia', 0);
  await participar('ST23', 'caio', 'Caio', 1, true);
  assert.deepEqual((await ana.ate((m) => m.eu)).historico, historico);
  const host = await ouvir('ST23', `chave=${CHAVE}`);
  const troca = { tipo: 'trocar', numero: 9, carta: 2, res: 'acertou' };
  assert.equal(await pedir('ST23', 'comando', { id: 'bia', ...troca }), 403);
  assert.equal(await pedir('ST23', 'comando', { id: 'ana', ...troca, res: 'outro' }), 400);
  assert.equal(await pedir('ST23', 'comando', { id: 'ana', ...troca, carta: 'x' }), 400);
  for (const [id, time] of [['ana', 0], ['caio', 1]]) {
    assert.equal(await pedir('ST23', 'comando', { id, ...troca }), 204);
    assert.deepEqual(await host.ate((m) => m.n === num(id)), { ...troca, time, n: num(id) });
  }
});

test('na revisão, só quem vai dar as próximas dicas passa a vez', { timeout: 5000 }, async () => {
  await publicar('SG23', { fase: 'resumo', time: 0, numero: 4, segue: { n: null } });
  const ana = await participar('SG23', 'ana', 'Ana', 1), caio = await participar('SG23', 'caio', 'Caio', 1), host = await ouvir('SG23', `chave=${CHAVE}`);
  const seguir = (id) => pedir('SG23', 'comando', { id, tipo: 'seguir', numero: 4 });
  assert.deepEqual([await seguir('ana'), await seguir('caio')], [403, 403]); // ninguém escolhido: só o aparelho principal
  await publicar('SG23', { fase: 'resumo', time: 0, numero: 4, segue: { n: num('caio') } });
  assert.deepEqual([await seguir('ana'), await seguir('caio')], [403, 204]);
  assert.deepEqual(await host.ate((m) => m.tipo === 'seguir'), { tipo: 'seguir', time: 1, numero: 4, n: num('caio') });
  await publicar('SG23', { fase: 'jogo', time: 0, numero: 4, segue: { n: num('caio') } });
  assert.equal(await seguir('caio'), 403); // fora da revisão não vale
  for (const c of [ana, caio, host]) c.fechar();
});

test('sorteio ao entrar equilibra os times, e só o aparelho principal sorteia de novo', { timeout: 5000 }, async () => {
  await publicar('VW23', { fase: 'espera', formacao: 'sorteio', principal: { nome: 'Edu', time: 0 } });
  const ids = ['ana', 'bia', 'caio', 'duda', 'eva'], times = (m) => ids.map((id) => m.pessoas.find((p) => p.n === num(id)).time);
  let ultimo;
  for (const id of ids) ultimo = await participar('VW23', id, id, 'sorteio');
  const antes = times(await ultimo.ate((m) => m.pessoas?.length === 5));
  assert.equal(antes.filter((t) => t === 1).length, 3); // com o Edu, 3 a 3
  await ultimo.fechar(); // a tela apagou: volta para o mesmo time
  const eva = await participar('VW23', 'eva', 'eva', 'sorteio');
  assert.deepEqual(times(await eva.ate((m) => m.pessoas?.length === 5)), antes);
  assert.equal(await pedir('VW23', 'juiz', { id: 'ana', para: num('ana') }), 204);
  const mudar = (chave, corpo) => fetch(`${base}/sala/VW23/times`, { method: 'POST', headers: { 'x-chave': chave }, body: JSON.stringify(corpo) }).then((r) => r.status);
  const troca = { times: [[num('ana'), 1 - antes[0]], [num('bia'), 7], 'x'] };
  assert.equal(await mudar('OUTRACHAVE123456', troca), 403);
  assert.equal(await mudar(CHAVE, { times: 'x' }), 400);
  assert.equal(await mudar(CHAVE, troca), 204);
  const m = await eva.ate((x) => x.pessoas?.find((p) => p.n === num('ana')).time !== antes[0]);
  assert.notEqual(m.juizes[antes[0]]?.nome, 'ana'); // mudou de time: perde o posto
  assert.deepEqual(times(m).slice(1), antes.slice(1));
});

test('quem não está na lista de nomes entra no time com menos gente', { timeout: 5000 }, async () => {
  await publicar('XY23', { fase: 'espera', formacao: 'nomes', lista: [{ nome: 'Ana', time: 0 }, { nome: 'Bia', time: 0 }, { nome: 'Caio', time: 1 }] });
  await participar('XY23', 'ana', 'Ana', 0); // já conta pela lista
  const ze = await participar('XY23', 'ze', 'Zé', 'sorteio');
  assert.equal((await ze.ate((m) => m.eu)).pessoas.find((p) => p.nome === 'Zé').time, 1);
});

test('depois de o servidor reiniciar, o juiz retoma o posto sem tomar o de outro', { timeout: 5000 }, async () => {
  await publicar('GH89', { fase: 'jogo' });
  const ana = await participar('GH89', 'ana', 'Ana', 0, true);
  assert.equal((await ana.ate((m) => m.eu)).juizes[0].nome, 'Ana');
  await participar('GH89', 'bia', 'Bia', 0, true);
  assert.equal((await ana.ate((m) => m.pessoas.length === 2)).juizes[0].nome, 'Ana');
});

test('sala recusa chave errada, corpo grande e pedido inválido', { timeout: 5000 }, async () => {
  await publicar('CD45', { fase: 'espera' });
  assert.equal((await publicar('CD45', {}, 'OUTRACHAVE123456')).status, 409);
  assert.equal((await publicar('EF67', {}, 'curta')).status, 400);
  assert.equal((await publicar('CD45', { x: 'a'.repeat(70_000) })).status, 400);
  assert.equal((await publicar('CD45', null)).status, 400);
  await participar('CD45', 'ana', 'Ana', 0, true);
  assert.equal(await pedir('CD45', 'comando', { id: 'ana', tipo: 'naopode', numero: 1, x: 'a'.repeat(5000) }), 400);
  assert.equal(await pedir('CD45', 'comando', { id: 'ana', tipo: 'outro', numero: 1 }), 400);
  assert.equal(await pedir('CD45', 'comando', { tipo: 'naopode', numero: 1 }), 403);
  assert.equal(await pedir('CD45', 'entrar', { id: 'fora', nome: 'Zé', time: 0 }), 403);
  assert.equal(await pedir('CD45', 'entrar', { id: 'ana', nome: '  ', time: 0 }), 400);
  assert.equal(await pedir('ZZ99', 'comando', { id: 'ana', tipo: 'naopode', numero: 1 }), 404);
  for (const [codigo, quem, status] of [['CD45', { chave: 'ERRADA' }, 403], ['CD45', { id: '' }, 400], ['ZZ99', { id: 'ana' }, 404]]) assert.equal((await pedirPasse(codigo, quem)).status, status);
  const { passe } = await (await pedirPasse('CD45', { id: 'leo' })).json(), abrir = () => fetch(`${base}/sala/CD45/eventos?passe=${passe}`);
  const primeira = await abrir();
  assert.deepEqual([primeira.status, (await abrir()).status], [200, 403]); // cada passe vale uma vez
  await primeira.body.cancel();
  assert.match(await (await fetch(`${base}/sala/CD45/eventos?chave=${CHAVE}`)).text(), /^retry: 2000\n\ndata: .*"inexistente"/); // a chave não abre mais pelo endereço, e a página antiga espera entre as tentativas
});

test('quem fiscaliza segura o posto enquanto a tela apaga por um instante', { timeout: 5000 }, async () => {
  await publicar('WX23', { fase: 'jogo', time: 0, principal: { nome: 'Edu', time: 0 } }); // o posto do time do Edu fica vago de propósito
  const ana = await participar('WX23', 'ana', 'Ana', 1), bia = await participar('WX23', 'bia', 'Bia', 1);
  await bia.ate((m) => m.pessoas.length === 2);
  await ana.fechar();
  assert.equal((await bia.ate((m) => m.pessoas.length === 1)).juizes[1].nome, 'Ana');
  await bia.ate((m) => m.juizes[1]?.nome === 'Bia');
});

test('o mesmo aparelho ocupa uma vaga só, e a conexão antiga é avisada', { timeout: 5000 }, async () => {
  await publicar('YZ23', { fase: 'espera' });
  const antiga = await ouvir('YZ23', 'id=ana');
  const host = await ouvir('YZ23', `chave=${CHAVE}`);
  await ouvir('YZ23', 'id=ana');
  await antiga.ate((m) => m.fase === 'repetida');
  await ouvir('YZ23', 'id=bia');
  await host.ate((m) => m.total === 2);
});

test('limites: salas novas por IP, sala parada cede a vaga e quem não lê é desligado', { timeout: 30_000 }, async () => {
  const s = criarServidor(undefined, 100);
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const b = `http://127.0.0.1:${s.address().port}`, L = 'BCDFGHJKLM';
  const abrir = (i, ip, estado = {}) => fetch(`${b}/sala/${[1000, 100, 10, 1].map((d) => L[Math.floor(i / d) % 10]).join('')}`, { method: 'PUT', headers: { 'x-chave': CHAVE, 'cf-connecting-ip': ip }, body: JSON.stringify(estado) }).then((r) => r.status);
  try {
    for (let i = 0; i < 20; i++) assert.equal(await abrir(i, 'a'), 200);
    assert.equal(await abrir(20, 'a'), 429);
    assert.equal(await abrir(0, 'a'), 200); // atualizar uma sala que já existe não conta
    const viva = await ouvir('BBBB', `chave=${CHAVE}`, b);
    for (let i = 20; i < 501; i++) assert.equal(await abrir(i, `ip${Math.floor(i / 20)}`), 200); // a 501ª entra no lugar de uma parada
    assert.equal((await pedirPasse('BBBC', { id: 'x' }, b)).status, 404);
    assert.equal((await pedirPasse('BBBB', { id: 'x' }, b)).status, 200); // a que tem aparelho conectado fica
    // Conecta e nunca lê: a fila passa de 1 MB, e o servidor desliga.
    const { passe } = await (await pedirPasse('BBBB', { id: 'mudo' }, b)).json(), mudo = connect(s.address().port, '127.0.0.1');
    mudo.on('error', () => {});
    mudo.write(`GET /sala/BBBB/eventos?passe=${passe} HTTP/1.1\r\nHost: x\r\n\r\n`);
    await viva.ate((m) => m.total === 1);
    mudo.pause();
    let saiu = false;
    const aviso = viva.ate((m) => m.total === 0).then(() => { saiu = true; });
    for (let i = 0; i < 600 && !saiu; i++) await abrir(0, 'a', { x: 'a'.repeat(60_000) });
    await aviso;
    mudo.destroy();
  } finally { s.close(); s.closeAllConnections(); }
});

test('servidor entrega o jogo e esconde o resto', async () => {
  for (const c of ['/', '/entrar.html?sala=AB23', '/cartas/geral.txt', '/fontes/overpass-latin.woff2', '/manifest.json']) assert.equal((await fetch(base + c)).status, 200, c);
  for (const c of ['/servidor.js', '/package.json', '/.git/config', '/dev/testar.sh', '/README.md', '/cartas/%2e%2e%2fpackage.json']) assert.equal((await fetch(base + c)).status, 404, c);
  const { headers } = await fetch(base);
  assert.equal((await fetch(base, { headers: { 'if-none-match': headers.get('etag') } })).status, 304);
});

test('com SITE, o servidor cuida só da sala e leva quem abrir o jogo para o endereço novo', async () => {
  const so = criarServidor('https://jogo.exemplo');
  await new Promise((ok) => so.listen(0, '127.0.0.1', ok));
  const b = `http://127.0.0.1:${so.address().port}`, ir = (c, o) => fetch(b + c, { redirect: 'manual', ...o });
  try {
    const r = await ir('/entrar.html?sala=AB23');
    assert.deepEqual([r.status, r.headers.get('location')], [301, 'https://jogo.exemplo/entrar.html?sala=AB23']);
    assert.equal((await ir('/acordar')).status, 204);
    const previa = await ir('/sala/AB23', { method: 'OPTIONS' });
    assert.deepEqual([previa.status, previa.headers.get('access-control-allow-headers')], [204, 'x-chave']);
    for (const [chave, status] of [[CHAVE, 200], ['curta', 400]]) {
      const p = await ir('/sala/AB23', { method: 'PUT', headers: { 'x-chave': chave }, body: '{}' });
      assert.deepEqual([p.status, p.headers.get('access-control-allow-origin')], [status, 'https://jogo.exemplo']);
    }
  } finally { so.close(); so.closeAllConnections(); }
});

// Matriz conferida com o leitor de QR Code do macOS; se o resumo mudar, o código pode ter ficado ilegível.
test('QR Code não mudou', () => {
  const m = qr('https://nao-pode.onrender.com/entrar.html?sala=B2CD');
  assert.equal(m.length, 29);
  assert.equal(createHash('sha256').update(m.map((l) => l.map(Number).join('')).join('\n')).digest('hex').slice(0, 16), '7b85ae18f78b2eaf');
});

test('nos 10 segundos finais liga a moldura e vibra uma vez por marca', async () => {
  const classes = new Set(), treme = [];
  globalThis.document = { body: { classList: { toggle: (c, sim) => (sim ? classes.add(c) : classes.delete(c)) } } };
  const { reta } = await import('../alerta.js');
  const v = (p) => treme.push(p);
  for (const s of [12, 11, 11]) reta(s, v);
  assert.equal(classes.has('urgente'), false);
  for (const s of [10, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]) reta(s, v);
  assert.ok(classes.has('urgente'));
  assert.deepEqual(treme, [[250, 100, 250], 90, 90, 90, 90, 90]);
  reta(null, v);
  assert.equal(classes.has('urgente'), false);
});

test('som do convidado: cada carta só para quem dá as dicas ou fiscaliza, fim para todos', async () => {
  const { somDaMudanca } = await import('../som.js');
  const e = (fase, numero, a, b) => ({ fase, numero, pontos: [a, b], time: 0 }), antes = e('jogo', 1, 2, 2);
  const casos = [[e('jogo', 2, 3, 2), 'acertou'], [e('jogo', 2, 2, 3), 'naopode'], [e('jogo', 2, 2, 2), 'pulou'], [e('jogo', 1, 2, 2), null], [e('pausa', 1, 2, 2), null]];
  for (const [agora, nome] of casos) { assert.equal(somDaMudanca(antes, agora, true), nome); assert.equal(somDaMudanca(antes, agora, false), null); }
  assert.equal(somDaMudanca(antes, e('resumo', 2, 2, 2), false), 'fim');
  assert.equal(somDaMudanca(e('resumo', 2, 2, 2), e('fim', 2, 3, 2), false), 'vitoria');
  assert.equal(somDaMudanca(null, e('fim', 2, 3, 2), false), null); // acabou de entrar
});

test('acento partido entre dois pedaços chega inteiro', async () => {
  const b = Buffer.from(JSON.stringify({ fase: 'espera', times: ['Leões', 'B'], pontos: [0, 0], time: 0 })), corte = b.indexOf(Buffer.from('õ')) + 1;
  await new Promise((ok, erro) => {
    const r = request(`${base}/sala/ACNT`, { method: 'PUT', headers: { 'x-chave': CHAVE } }, (x) => { x.resume(); ok(); }).on('error', erro);
    r.write(b.subarray(0, corte)); setTimeout(() => r.end(b.subarray(corte)), 50);
  });
  const { passe } = await (await pedirPasse('ACNT', { id: 'ze' })).json();
  const r = await fetch(`${base}/sala/ACNT/eventos?passe=${passe}`), leitor = r.body.getReader();
  assert.match(new TextDecoder().decode((await leitor.read()).value), /Leões/);
  await leitor.cancel();
});

test('quem pede passes sem parar não derruba o passe dos outros', async () => {
  await fetch(`${base}/sala/PASS`, { method: 'PUT', headers: { 'x-chave': CHAVE }, body: '{"fase":"espera","time":0}' });
  const pedir = (ip) => fetch(`${base}/sala/PASS/passe`, { method: 'POST', headers: { 'cf-connecting-ip': ip }, body: '{"id":"a"}' }).then((r) => r.json());
  const { passe } = await pedir('10.0.0.1');
  for (let i = 0; i < 201; i++) await pedir('10.0.0.2');
  const r = await fetch(`${base}/sala/PASS/eventos?passe=${passe}`);
  assert.equal(r.status, 200);
  await r.body.cancel();
});

test('QR Code só é aceito se for de uma sala', async () => {
  const { codigoDe } = await import('../leitor.js');
  assert.equal(codigoDe('https://naopode.onrender.com/entrar.html?sala=B2CD'), 'B2CD');
  assert.equal(codigoDe('http://192.168.1.6:4173/entrar.html?x=1&sala=b2cd'), 'B2CD');
  for (const x of ['https://exemplo.com', 'B2CD', '?sala=B2C', '?sala=B2CDE']) assert.equal(codigoDe(x), null, x);
});

test('jsQR lê o QR Code que o jogo desenha', async () => {
  globalThis.self = globalThis;
  await import('../jsqr.js');
  const link = 'https://naopode.onrender.com/entrar.html?sala=B2CD', m = qr(link), p = 4, lado = (m.length + 8) * p, px = new Uint8ClampedArray(lado * lado * 4).fill(255);
  for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) if (m[Math.floor(y / p) - 4]?.[Math.floor(x / p) - 4]) px.fill(0, (y * lado + x) * 4, (y * lado + x) * 4 + 3);
  assert.equal(globalThis.jsQR(px, lado, lado).data, link);
});

test('contagem da espera: some nos 2 primeiros segundos e parte de quando o servidor foi chamado', async () => {
  globalThis.location ??= { hostname: 'localhost' };
  const { quantoFalta } = await import('../espera.js');
  assert.equal(quantoFalta(100_000, 101_000, 90_000), null);
  assert.equal(quantoFalta(100_000, 110_000, 90_000), 40_000); // chamado ao abrir o jogo, 20 s antes
  assert.equal(quantoFalta(200_000, 210_000, 90_000), 50_000); // chamado há muito tempo: já dormiu de novo
  assert.equal(quantoFalta(100_000, 190_000, 90_000), 0);
});
