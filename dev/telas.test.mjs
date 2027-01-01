// Abre o jogo no Google Chrome, sem janela, e joga como uma pessoa: toca nos botões e confere o que aparece.
// Conversa direto com o Chrome (CDP), sem instalar nada. Precisa do Node 22 ou mais novo.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { criarServidor } from '../servidor.js';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const servidor = criarServidor(undefined, 100);
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${servidor.address().port}/`;
const perfil = await mkdtemp(join(tmpdir(), 'nao-pode-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, '--no-first-run', '--no-default-browser-check', '--mute-audio'], { stdio: ['ignore', 'ignore', 'pipe'] });
const endereco = await new Promise((ok, erro) => {
  let t = '';
  chrome.on('error', erro).on('exit', () => erro(new Error(`o Chrome fechou: ${t}`)));
  chrome.stderr.on('data', (d) => { t += d; const m = t.match(/ws:\/\/\S+/); if (m) ok(m[0]); });
});
const ws = new WebSocket(endereco), respostas = new Map(), ouvintes = new Map();
await new Promise((ok, erro) => { ws.onopen = ok; ws.onerror = erro; });
let ultimo = 0;
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (!m.id) return ouvintes.get(m.sessionId)?.(m);
  const [ok, erro] = respostas.get(m.id);
  respostas.delete(m.id);
  if (m.error) erro(new Error(m.error.message)); else ok(m.result);
};
const mandar = (method, params = {}, sessionId) => new Promise((ok, erro) => { respostas.set(++ultimo, [ok, erro]); ws.send(JSON.stringify({ id: ultimo, method, params, sessionId })); });
after(async () => {
  const saiu = new Promise((ok) => chrome.on('exit', ok));
  chrome.kill();
  await saiu;
  servidor.close(); servidor.closeAllConnections();
  await rm(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

/** Um aparelho novo, com a própria memória. */
async function aparelho(caminho = '', { largura = 375, altura = 812, config, partida } = {}) {
  const { browserContextId } = await mandar('Target.createBrowserContext');
  const { targetId } = await mandar('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await mandar('Target.attachToTarget', { targetId, flatten: true });
  const cdp = (m, p) => mandar(m, p, sessionId), erros = [];
  ouvintes.set(sessionId, ({ method, params }) => { if (method === 'Runtime.exceptionThrown') erros.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text); });
  await Promise.all([cdp('Runtime.enable'), cdp('Page.enable'), cdp('Emulation.setFocusEmulationEnabled', { enabled: true }), cdp('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: true })]);
  if (config) await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('np-config', ${JSON.stringify(JSON.stringify(config))})` });
  if (partida) await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('np-partida', ${JSON.stringify(JSON.stringify(partida))})` });
  await cdp('Page.navigate', { url: base + caminho });
  async function ver(codigo) {
    const r = await cdp('Runtime.evaluate', { expression: codigo, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  async function ate(codigo, oque = codigo) {
    for (const fim = Date.now() + 8000; ;) {
      const v = await ver(codigo).catch(() => null); // a página pode estar trocando
      if (v) return v;
      if (Date.now() > fim) throw new Error(`não aconteceu: ${oque}. Tela: ${await ver('document.body.dataset.tela')}. Erros: ${erros}`);
      await esperar(40);
    }
  }
  const texto = (s) => ver(`document.querySelector(${JSON.stringify(s)}).innerText`);
  const tela = (nome) => ate(`document.body.dataset.tela === '${nome}'`);
  let telaDoToque;
  /** Toca de verdade: o botão precisa estar parado, à vista e sem nada na frente. */
  async function tocar(s, { rapido = false } = {}) {
    const agora = await ver('document.body.dataset.tela');
    if (!rapido && agora !== telaDoToque) { await esperar(420); telaDoToque = agora; } // o jogo ignora toques logo após a troca de tela
    let antes;
    const [x, y] = await (async () => {
      for (const fim = Date.now() + 8000; ;) {
        const p = await ver(`(() => { const b = document.querySelector(${JSON.stringify(s)}); if (!b || b.disabled) return null;
          let r = b.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) { b.scrollIntoView({ block: 'center' }); r = b.getBoundingClientRect(); }
          if (!b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) { b.scrollIntoView({ block: 'center' }); r = b.getBoundingClientRect(); } // atrás do bloco do pé da tela: rola, como uma pessoa faria
          const x = r.x + r.width / 2, y = r.y + r.height / 2; return b.contains(document.elementFromPoint(x, y)) ? [x, y] : null; })()`);
        if (p && (rapido || String(p) === antes)) return p;
        antes = String(p);
        if (Date.now() > fim) throw new Error(`não dá para tocar em ${s}: sumiu, está desligado ou tem algo na frente. Tela: ${agora}`);
        await esperar(40);
      }
    })();
    for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }
  const escrever = (s, valor) => ver(`document.querySelector(${JSON.stringify(s)}).value = ${JSON.stringify(valor)}; 1`);
  return { ver, ate, texto, tela, tocar, escrever, erros, async fechar() { assert.deepEqual(erros, []); ouvintes.delete(sessionId); await mandar('Target.disposeBrowserContext', { browserContextId }); } };
}
const placar = "[...document.querySelectorAll('.tela:not([hidden]) .placar b')].map((b) => b.textContent).join('x')";
const lista = [['Ana', 0], ['Caio', 0], ['Bia', 1], ['Duda', 1]].map(([nome, time]) => ({ nome, time }));
async function terminarRodada(a) {
  await a.tocar('#pausar'); await a.tocar('#terminar'); await a.tocar('#confirmar-sim');
  await a.tela('resumo');
}

describe('telas', { concurrency: true }, () => {
test('um aparelho: rodízio de nomes, pontos, toque duplo e aviso ao encerrar', async () => {
  const a = await aparelho('', { config: { formacao: 'nomes', lista } });
  await a.tocar('#jogar'); await a.tocar('#modo-um'); await a.tocar('#comecar'); await a.tela('passar');
  assert.equal(await a.texto('#passar-quem'), 'Entregue o aparelho para Ana');
  assert.match(await a.texto('#passar-texto'), /^Bia fica ao lado/);
  await a.tocar('#pronto'); await a.tela('jogo');
  const resposta = await a.texto('#resposta');
  await a.tocar('#acertou');
  await a.ate(`${placar} === '1x0'`);
  assert.notEqual(await a.texto('#resposta'), resposta);
  await a.ate("!document.querySelector('.saindo')", 'a carta antiga sair da mesa');
  await esperar(400); // dois pontos seguidos contam como toque duplo
  await a.tocar('#naopode');
  await a.ate(`${placar} === '1x1'`);
  await terminarRodada(a);
  await a.ate("document.querySelector('.cortina')?.textContent.includes('Acabou a vez do Time Azul')", 'a cortina avisar o fim do turno');
  assert.match(await a.texto('#resumo-doca'), /Time Amarelo\s+Bia dá as dicas\s+Revisamos, passar a vez/);
  assert.deepEqual(await a.ver("[...document.querySelectorAll('#resumo-cartas li')].map((l) => l.querySelector('.res').dataset.res + ':' + !l.querySelector('.detalhe').hidden)"), ['acertou:false', 'naopode:true', 'pulou:false']); // só a falta já vem aberta
  await a.tocar('#encerrar');
  assert.match(await a.texto('#confirmar-texto'), /jogou uma rodada a mais/);
  await a.tocar('#confirmar-nao');
  await a.tocar('#seguir'); await a.tela('passar');
  await a.tocar('#pronto', { rapido: true }); // segundo toque de um toque duplo
  await esperar(100);
  await a.tela('passar');
  assert.match(await a.texto('#passar-quem'), /Entregue o aparelho para Bia/);
  await a.fechar();
});

test('pontos para vencer: valor próprio vale na partida e fica guardado', async () => {
  const a = await aparelho();
  await a.tocar('#jogar'); await a.tocar('#modo-um'); await a.tela('config');
  await a.tocar('#mais summary'); await a.tocar('[name=meta][value=outra]');
  const digitar = (v) => a.ver(`(() => { const c = document.querySelector('#meta-outra'); c.focus(); c.value = '${v}'; c.dispatchEvent(new Event('input')); c.blur(); return c.value; })()`);
  assert.equal(await digitar('15'), '15');
  assert.equal(await digitar('0'), '15'); // inválido volta ao último que valia
  assert.equal(await digitar(''), '15');
  assert.match(await a.texto('#mais-resumo'), /15 pontos/);
  await a.tocar('#config-voltar'); await a.tela('modo'); await a.tocar('#modo-um'); await a.tela('config');
  assert.deepEqual(await a.ver("[document.querySelector('[name=meta]:checked').value, document.querySelector('#meta-outra').value, document.querySelector('#meta-campo').hidden]"), ['outra', '15', false]);
  await a.tocar('#comecar'); await a.tocar('#pronto'); await a.tela('jogo');
  await terminarRodada(a);
  assert.match(await a.texto('#resumo-falta'), /até 15 pontos/);
  await a.fechar();
});

test('janelas abrem, fecham e não ficam na frente', async () => {
  const a = await aparelho();
  await a.tocar('[data-tela=inicio] #inicio [data-regras]');
  await a.ate("document.querySelector('#regras').open");
  for (const n of [1, 2]) {
    await a.tocar(`#regras details:nth-of-type(${n}) summary`);
    await a.ate(`document.querySelector('#regras details:nth-of-type(${n})').open`);
  }
  await a.tocar('#regras form button');
  await a.ate("getComputedStyle(document.querySelector('#regras')).display === 'none'", 'a janela sumir da tela');
  await a.tocar('#jogar'); await a.tela('modo');
  await a.fechar();
});

test('sala: cada aparelho vê o que deve, do convite ao ponto', async () => {
  const dono = await aparelho('', { config: { tempo: 60 } });
  await dono.tocar('#jogar'); await dono.tocar('#modo-sala'); await dono.tocar('#comecar');
  await dono.ate("document.querySelector('#eu').open");
  await dono.escrever('#eu-nome', 'Kaio'); await dono.tocar('[data-eu="0"]'); await dono.tela('turma');
  const codigo = await dono.ate("document.querySelector('#sala-codigo').textContent");
  const [ana, bia] = await Promise.all([['Ana', 0], ['Bia', 1]].map(async ([nome, time]) => {
    const c = await aparelho(`entrar.html?sala=${codigo}`);
    await c.tela('papel');
    await c.escrever('#nome', nome); await c.tocar(`[data-time="${time}"]`); await c.tela('ranking');
    return c;
  }));
  await dono.ate("document.querySelector('#sala-times').innerText.replace(/\\s+/g, ' ').includes('Ana, Kaio')", 'Ana aparecer no time do dono');
  await dono.tocar('#turma-comecar'); await dono.tela('passar');
  await ana.ate("document.querySelector('#ranking-fiscal').textContent.includes('você vai adivinhar')");
  await dono.tocar('#pronto'); await dono.tela('jogo');
  await Promise.all([ana.ate("document.querySelector('#ranking-titulo').textContent === 'Adivinhe!'"), bia.tela('botao')]);
  await bia.ate("document.querySelector('#mesa h2').textContent");
  assert.equal(await bia.texto('#mesa h2'), await dono.texto('#resposta')); // quem fiscaliza vê a mesma carta
  assert.equal(await ana.ver("[...document.querySelectorAll('.carta h2')].map((h) => h.textContent).join('')"), ''); // quem adivinha não recebe carta
  await bia.ver("window.saiu = false; new MutationObserver((ms) => { if (ms.some((m) => [...m.addedNodes].some((n) => n.classList?.contains('saindo')))) saiu = true; }).observe(document.querySelector('#mesa'), { childList: true }); 1");
  await bia.tocar('#naopode');
  await Promise.all([dono.ate(`${placar} === '0x1'`), ana.ate(`${placar} === '0x1'`), bia.ate('saiu', 'a carta antiga sair na tela da Bia')]);
  await terminarRodada(dono);
  await ana.ate("document.querySelector('#doca').innerText.includes('Esperando Bia ou Kaio passar a vez')");
  assert.equal(await ana.ver("document.querySelector('#pronto').hidden"), true);
  await bia.ate("document.querySelector('#pronto').textContent === 'Revisamos, passar a vez'");
  // Com pedido de troca sem resposta, ninguém passa a vez.
  await bia.tocar('#historico-lista li:first-child .detalhe .placa');
  await Promise.all([dono.ate("document.querySelector('#seguir').textContent === 'Ver pedido de troca'"), bia.ate("document.querySelector('#doca').innerText.includes('Esperando Kaio responder ao pedido de troca')")]);
  await esperar(520);
  await dono.tocar('#trocas .preta'); // recusar
  await bia.ate("!document.querySelector('#pronto').hidden");
  await bia.tocar('#pronto'); await dono.tela('passar'); // a próxima a dar as dicas passa a vez do próprio celular
  await bia.ate("document.querySelector('#pronto').textContent === 'Começar a rodada'");
  await bia.tocar('#pronto', { rapido: true }); // segundo toque de um toque duplo não começa a rodada
  await esperar(550);
  await Promise.all([dono.tela('passar'), ana.ate("document.querySelector('#doca').innerText.includes('Esperando Bia começar')")]);
  assert.equal(await dono.texto('#passar-espera'), 'Esperando Bia começar');
  await bia.tocar('#pronto'); await bia.tela('dica');
  await bia.tocar('[data-dica=acertou]');
  await Promise.all([dono.ate(`${placar} === '0x2'`), ana.tela(await ana.ver("document.body.dataset.tela"))]);
  await Promise.all([dono, ana, bia].map((c) => c.fechar()));
});

const GRANDE = "document.documentElement.style.fontSize = '200%'; 1";
/** O que passa da largura do celular na tela e na janela abertas. O celular alarga a página inteira para caber, então innerWidth não serve de medida. */
const SOBRA = `[...document.querySelectorAll('.tela:not([hidden]), .tela:not([hidden]) *, dialog[open], dialog[open] *')].filter((e) => !e.closest('.so-leitor, svg') && e.getBoundingClientRect().width && e.getBoundingClientRect().right > 321).map((e) => e.tagName + '#' + e.id + '.' + e.className + ': ' + e.textContent.trim().slice(0, 30)).join('; ')`;

test('sala: um pedido que nunca responde não trava a abertura', async () => {
  const a = await aparelho();
  await a.ver(`{ const pedir = fetch, prazo = AbortSignal.timeout.bind(AbortSignal); let n = 0; AbortSignal.timeout = () => prazo(300);
    window.fetch = (u, o) => o?.method === 'PUT' && !n++ ? new Promise((_, erro) => o.signal?.addEventListener('abort', () => erro(o.signal.reason))) : pedir(u, o); 1 }`);
  await a.tocar('#jogar'); await a.tocar('#modo-sala'); await a.tocar('#comecar');
  await a.ate("document.querySelector('#eu').open");
  await a.escrever('#eu-nome', 'Ana'); await a.tocar('[data-eu="0"]');
  await a.tela('turma');
  await a.ate("document.querySelector('[data-sala-titulo]').textContent === 'Chame a turma'", 'a sala abrir na segunda tentativa');
  await a.fechar();
});

test('tela pequena com letra a 200%: nada passa da largura em nenhuma tela ou janela', async () => {
  for (const pagina of ['', 'entrar.html']) {
    const a = await aparelho(pagina, { largura: 320, altura: 640 });
    await a.ate("document.querySelector('.tela:not([hidden])')"); await a.ver(GRANDE);
    await a.ver("for (const d of document.querySelectorAll('details')) d.open = true; if (document.querySelector('#meta-campo')) document.querySelector('#meta-campo').hidden = false; 1");
    const largas = [], medir = async (nome) => { const s = await a.ver(`${SOBRA} || [...document.querySelectorAll('dialog[open], .ajustes, summary')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => 'rola de lado: ' + e.id + ' ' + e.textContent.trim().slice(0, 30)).join('; ')`); if (s) largas.push(`${nome} => ${s}`); };
    for (const id of await a.ver("[...document.querySelectorAll('.tela')].map((t) => t.id)")) {
      await a.ver(`for (const t of document.querySelectorAll('.tela')) t.hidden = t.id !== '${id}'; 1`);
      await medir(`tela ${id}`);
    }
    for (const id of await a.ver("[...document.querySelectorAll('dialog')].map((d) => { d.onclose = null; return d.id; })")) {
      await a.ver(`document.getElementById('${id}').style.animation = 'none'; document.getElementById('${id}').showModal(); 1`);
      await medir(`janela ${id}`);
      await a.ver(`document.getElementById('${id}').close(); 1`);
    }
    assert.deepEqual(largas, []);
    await a.fechar();
  }
});

test('fim do turno no pior caso: nomes largos, palavra comprida, 48 cartas e letra a 200%', async () => {
  const proibidas = ['paralelepípedo', 'desenvolvimento', 'responsabilidade', 'otorrinolaringologista', 'constitucionalmente'];
  const cartas = Array.from({ length: 48 }, (_, i) => ({ resposta: i ? `Palavra ${i}` : 'Otorrinolaringologista', proibidas, res: ['naopode', 'acertou', 'pulou'][i % 3] }));
  const times = ['W'.repeat(18), 'Os Maravilhosos WW'], rodada = (time) => ({ time, tempo: true, cartas });
  const partida = { times, tempo: 60, meta: 20, temas: ['geral'], pular: false, permissao: true, rodizio: true, dicas: {}, ultima: [{}, {}], passando: false, rodadas: [rodada(0)] };
  await Promise.all([false, true].map(async (grande) => {
    const a = await aparelho('', { largura: 320, altura: 640, partida, config: { times, formacao: 'nomes', lista: [{ nome: 'W'.repeat(14), time: 1 }, { nome: 'Jo', time: 0 }] } });
    await a.tela('inicio'); if (grande) await a.ver(GRANDE);
    await a.tocar('#continuar'); await a.tela('resumo');
    assert.equal(await a.ver(SOBRA), '');
    assert.ok(await a.ver("(() => { const r = document.querySelector('#seguir').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()"), 'o botão de seguir fica à vista sem rolar');
    await a.tocar('#seguir'); await a.tela('passar');
    assert.equal(await a.ver(SOBRA), '');
    await a.fechar();
  }));
  const a = await aparelho('', { partida: { ...partida, rodadas: [{ ...rodada(0), cartas: Array(25).fill({ ...cartas[0], res: 'acertou' }) }, { ...rodada(1), cartas: [cartas[2]] }] } });
  await a.tocar('#continuar'); await a.tela('resumo');
  assert.match(await a.texto('#resumo-doca'), /A partida acabou\s+Ver resultado/);
  assert.equal(await a.ver("document.querySelector('#encerrar').hidden"), true);
  await a.tocar('#seguir'); await a.tela('fim');
  await a.fechar();
});

test('letra a 200%: dá para jogar, e o relógio não cobre o placar', async () => {
  const a = await aparelho('', { largura: 320, altura: 640, config: { formacao: 'nomes', lista } });
  await a.tela('inicio'); await a.ver(GRANDE);
  for (const passo of ['#jogar', '#modo-um', '#comecar', '#pronto']) { await a.tocar(passo); assert.equal(await a.ver(SOBRA), '', `depois de ${passo}`); }
  await a.tela('jogo');
  assert.equal(await a.ver(SOBRA), '');
  assert.equal(await a.ver(`(() => { const r = document.querySelector('#jogo .relogio').getBoundingClientRect(); return [...document.querySelectorAll('#jogo .placar b')].every((b) => b.getBoundingClientRect().right <= r.left && b.getBoundingClientRect().right <= b.parentElement.getBoundingClientRect().right); })()`), true);
  await a.fechar();
});
});
