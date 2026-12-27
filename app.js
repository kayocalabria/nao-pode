import { TEMAS, TEMPO, METAS, normal, lerCartas, montarBaralho, placar, terminou } from './jogo.js';
import { sala, configurar, abrir, fechar, publicar } from './sala.js';
import { qr } from './qr.js';
import { pintarCarta, ajustar } from './carta.js';
import { reta, FINAL } from './alerta.js';

const $ = (id) => document.getElementById(id);
const calmo = matchMedia('(prefers-reduced-motion: reduce)');
const RES = { acertou: ['Acertou', 'i-certo'], naopode: ['Não pode', 'i-proibido'], pulou: ['Pulou', 'i-pular'] };

// ---------- Memória no aparelho ----------
const guardado = {
  ler(chave, padrao) { try { return JSON.parse(localStorage.getItem(chave)) ?? padrao; } catch { return padrao; } },
  gravar(chave, valor) { try { localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* sem espaço ou aba privada: o jogo segue sem memória */ } },
};
const config = { times: ['Time Azul', 'Time Amarelo'], tempo: 60, meta: 20, temas: ['geral'], pular: false, permissao: true, som: true, ...guardado.ler('np-config', {}) };
const vistas = new Set(guardado.ler('np-vistas', []));
let partida = guardado.ler('np-partida', null); // { times, tempo, meta, temas, pular, permissao, rodadas }

// ---------- Cartas ----------
const cartas = {};
const carregando = Promise.all(TEMAS.map(async ({ id }) => {
  const r = await fetch(`cartas/${id}.txt`);
  if (!r.ok) throw new Error(`cartas/${id}.txt: ${r.status}`);
  cartas[id] = lerCartas(await r.text());
}));
let baralho = [];
function comprar() {
  if (!baralho.length) baralho = montarBaralho(partida.temas.map((t) => cartas[t]), vistas);
  const c = baralho.shift();
  const chave = normal(c.resposta);
  vistas.delete(chave); vistas.add(chave); // a mais recente vai para o fim da lista
  return c;
}

// ---------- Som, vibração e tela acesa ----------
let audio;
function ligarAudio() {
  audio ??= new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
}
function nota(freq, inicio, dur, tipo = 'triangle', vol = 0.2) {
  if (!config.som || !audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + inicio;
  o.type = tipo; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur);
}
const vibrar = (p) => config.som && navigator.vibrate?.(p);
const sons = {
  acertou() { nota(660, 0, .12); nota(990, .09, .22); vibrar(30); },
  naopode() { nota(140, 0, .5, 'sawtooth', .28); nota(147, 0, .5, 'square', .16); vibrar([90, 40, 160]); },
  pulou() { nota(330, 0, .08); },
  tique() { nota(880, 0, .05, 'square', .07); },
  fim() { [523, 415, 330].forEach((f, i) => nota(f, i * .16, .3, 'square', .14)); vibrar([200, 80, 200]); },
  vitoria() { [523, 659, 784, 1047].forEach((f, i) => nota(f, i * .12, .35)); },
};
let trava;
async function manterAcesa(sim) {
  try {
    if (!sim) { await trava?.release(); trava = null; return; }
    trava = await navigator.wakeLock?.request('screen');
  } catch { /* o navegador recusou: a tela só apaga no tempo normal */ }
}

// ---------- Telas ----------
function mostrar(tela, cor = '') {
  for (const s of document.querySelectorAll('.tela')) s.hidden = s.id !== tela;
  document.body.dataset.tela = tela;
  document.body.dataset.cor = cor;
  scrollTo(0, 0);
  document.querySelector('meta[name=theme-color]').content =
    cor === '0' ? '#0b4fb3' : cor === '1' || tela === 'inicio' ? '#ffc20e' : '#2b2e33';
  $(tela).querySelector('h1').focus({ preventScroll: true });
  publicar();
}
const icone = (id) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('aria-hidden', 'true');
  s.append(document.createElementNS(s.namespaceURI, 'use'));
  s.firstChild.setAttribute('href', `#${id}`);
  return s;
};
const el = (tag, props = {}, ...filhos) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...filhos);
  return e;
};
let naTela = { times: config.times, pontos: [0, 0] }; // último placar mostrado, para a sala
function pintarPlacar() {
  const pontos = placar(partida.rodadas);
  if (rodada) placar([rodada]).forEach((n, i) => { pontos[i] += n; });
  for (const alvo of document.querySelectorAll('[data-placar]')) {
    alvo.replaceChildren(...partida.times.map((nome, i) =>
      el('div', { className: i ? 'amarelo' : 'azul' }, el('span', { textContent: nome }), el('b', { textContent: pontos[i] }))));
  }
  naTela = { times: partida.times, pontos };
  return pontos;
}
function inicio() {
  $('continuar').hidden = !partida;
  mostrar('inicio');
}

// ---------- Configuração ----------
function pintarConfig() {
  publicar();
  $('tempo').textContent = `${config.tempo} s`;
  $('tempo-menos').disabled = config.tempo <= TEMPO.min;
  $('tempo-mais').disabled = config.tempo >= TEMPO.max;
  $('permissao').parentElement.hidden = !config.pular;
  $('comecar').setAttribute('aria-disabled', !config.temas.length);
  $('comecar').textContent = config.temas.length ? 'Começar partida' : 'Escolha pelo menos um tema';
  guardado.gravar('np-config', config);
}
function abrirConfig() {
  $('time0').value = config.times[0];
  $('time1').value = config.times[1];
  for (const c of ['pular-sim', 'permissao', 'som']) $(c).checked = config[c === 'pular-sim' ? 'pular' : c];
  for (const { id } of TEMAS) $(`tema-${id}`).checked = config.temas.includes(id);
  document.querySelector(`[name=meta][value="${config.meta}"]`).checked = true;
  pintarConfig();
  mostrar('config');
}
$('lista-temas').append(...TEMAS.map(({ id, nome, adulto }) => {
  const caixa = el('input', { type: 'checkbox', id: `tema-${id}` });
  const marcar = () => {
    config.temas = TEMAS.map((t) => t.id).filter((t) => $(`tema-${t}`).checked);
    pintarConfig();
  };
  caixa.addEventListener('change', () => {
    if (!adulto || !caixa.checked) return marcar();
    caixa.checked = false;
    $('maiores').returnValue = '';
    $('maiores').onclose = () => { caixa.checked = $('maiores').returnValue === 'sim'; marcar(); };
    $('maiores').showModal();
  });
  return el('label', {}, adulto ? el('span', { className: 'selo', textContent: '18', ariaHidden: 'true' }) : icone(`t-${id}`),
    el('span', { className: 'nome', textContent: nome }), el('span', { className: 'qtd', id: `qtd-${id}` }), caixa);
}));
$('metas').append(...METAS.map((m) => {
  const r = el('input', { type: 'radio', name: 'meta', value: m });
  r.addEventListener('change', () => { config.meta = m; pintarConfig(); });
  return el('label', {}, r, m ? String(m) : 'Sem limite');
}));
carregando.then(() => {
  for (const { id } of TEMAS) $(`qtd-${id}`).textContent = cartas[id].length;
}, () => {
  $('lista-temas').prepend(el('p', { textContent: 'As cartas não carregaram. Confira a internet e recarregue a página.' }));
});
const mudarTempo = (d) => { config.tempo = Math.min(TEMPO.max, Math.max(TEMPO.min, config.tempo + d)); pintarConfig(); };
$('tempo-menos').onclick = () => mudarTempo(-TEMPO.passo);
$('tempo-mais').onclick = () => mudarTempo(TEMPO.passo);
$('pular-sim').onchange = (e) => { config.pular = e.target.checked; pintarConfig(); };
$('permissao').onchange = (e) => { config.permissao = e.target.checked; pintarConfig(); };
$('som').onchange = (e) => { config.som = e.target.checked; pintarConfig(); };
[0, 1].forEach((i) => {
  $(`time${i}`).oninput = (e) => { config.times[i] = e.target.value.trim() || ['Time Azul', 'Time Amarelo'][i]; pintarConfig(); };
});
$('form').onsubmit = (e) => { e.preventDefault(); if (config.temas.length) novaPartida(); };

// ---------- Partida ----------
let rodada = null; // { time, cartas: [{ resposta, proibidas, res, juiz }] }
let numero = 0; // muda a cada carta mostrada: um toque atrasado do juiz não vale para a carta seguinte
let atual, restante, marca, quadro, ultimoToque = 0;
let pedido = false; // esperando o juiz adversário deixar pular a carta atual

async function novaPartida() {
  try { await carregando; } catch { return; }
  const { times, tempo, meta, temas, pular, permissao } = config;
  partida = { times: [...times], tempo, meta, temas: [...temas], pular, permissao, rodadas: [] };
  baralho = [];
  salvar();
  passar();
}
const salvar = () => { guardado.gravar('np-partida', partida); guardado.gravar('np-vistas', [...vistas]); };

function passar() {
  const time = partida.rodadas.length % 2;
  pintarPlacar();
  $('passar-titulo').textContent = `${partida.times[time]}, é a sua vez`;
  $('passar-texto').textContent = `Entregue o aparelho para quem vai dar as dicas. São ${partida.tempo} segundos.`;
  mostrar('passar', String(time));
}

async function comecarRodada() {
  ligarAudio();
  try { await carregando; } catch { return; }
  rodada = { time: partida.rodadas.length % 2, cartas: [] };
  restante = partida.tempo * 1000;
  mostrar('jogo', String(rodada.time));
  pintarPlacar();
  virar();
  correr();
  manterAcesa(true);
}
function virar(carta = comprar()) {
  atual = carta;
  numero++;
  $('desfazer').disabled = !rodada.cartas.length;
  pedir(false);
  pintarCarta($('carta'), atual);
  publicar();
}
addEventListener('resize', () => { if (rodada) ajustar($('carta')); });
function correr() {
  marca = performance.now();
  cancelAnimationFrame(quadro);
  let segundo = Math.ceil(restante / 1000);
  const passo = (agora) => {
    restante -= agora - marca; marca = agora;
    const s = Math.max(0, Math.ceil(restante / 1000));
    if (s !== segundo && s <= FINAL && s > 0) sons.tique();
    segundo = s;
    pintarRelogio(s);
    if (restante <= 0) return acabou();
    quadro = requestAnimationFrame(passo);
  };
  pintarRelogio(segundo);
  quadro = requestAnimationFrame(passo);
}
function pintarRelogio(s) {
  if ($('segundos').textContent !== String(s)) $('segundos').textContent = s;
  $('anel').style.strokeDashoffset = 1 - Math.max(0, restante) / (partida.tempo * 1000);
  $('segundos').parentElement.classList.toggle('acabando', s <= FINAL);
  reta(s, vibrar);
}

// A carta antiga sai por cima da nova, sem travar os botões.
function despedir(res) {
  const velha = $('carta').cloneNode(true);
  velha.classList.add('saindo');
  velha.ariaHidden = 'true';
  velha.removeAttribute('aria-live');
  velha.removeAttribute('id');
  velha.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
  $('mesa').querySelectorAll('.saindo').forEach((e) => e.remove());
  $('mesa').append(velha);
  if (res === 'naopode') {
    const c = document.querySelector('.emblema').cloneNode(true);
    c.setAttribute('class', 'carimbo');
    velha.append(c);
    if (!calmo.matches) c.animate([{ transform: 'scale(1.9) rotate(-12deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 170, easing: 'cubic-bezier(.3,0,.2,1)' });
  }
  const fim = { acertou: 'translateY(-115%) rotate(3deg)', pulou: 'translateX(-115%) rotate(-4deg)', naopode: 'translateY(120%) rotate(-5deg)' }[res];
  const quadros = calmo.matches ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: 'none' }, { transform: fim }];
  velha.animate(quadros, { duration: 280, delay: res === 'naopode' ? 620 : 0, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' })
    .finished.then(() => velha.remove(), () => {});
}
function pedir(sim) {
  pedido = sim;
  $('pular').hidden = !partida.pular;
  $('pular').setAttribute('aria-disabled', sim);
  $('pular-texto').textContent = sim ? 'Pedindo' : 'Pular';
}
const juizAdversario = () => sala.situacao === 'aberta' && !!sala.juizes[1 - rodada.time]?.presente;
// Sem juiz adversário na sala não há a quem pedir: pula direto, como num aparelho só.
function pular() {
  if (!rodada || !partida.pular || pedido) return;
  if (!partida.permissao || !juizAdversario()) return responder('pulou');
  if (document.querySelector('dialog[open]') || performance.now() - ultimoToque < 350) return;
  pedir(true);
  publicar();
}
function responder(res, juiz = false) {
  const agora = performance.now();
  if (!rodada || document.querySelector('dialog[open]') || (!juiz && agora - ultimoToque < 350)) return; // toque duplo não conta duas cartas
  ultimoToque = juiz ? agora + 850 : agora; // se os dois marcarem a mesma falta, o toque daqui não cai na carta nova
  rodada.cartas.push({ ...atual, res, juiz: juiz && res === 'naopode' });
  sons[res]();
  despedir(res);
  pintarPlacar();
  virar();
}
// Desfazer a última carta devolve a carta à mesa; uma mais antiga só perde o ponto.
function desfazer(i = rodada ? rodada.cartas.length - 1 : -1) {
  if (i < 0 || document.querySelector('dialog[open]')) return;
  $('mesa').querySelectorAll('.saindo').forEach((e) => e.remove());
  sons.pulou();
  if (i < rodada.cartas.length - 1) { rodada.cartas[i].res = 'pulou'; pintarPlacar(); return publicar(); }
  const carta = rodada.cartas.pop();
  baralho.unshift(atual);
  pintarPlacar();
  virar(carta);
}
function pausar() {
  if (!rodada || $('pausa').open) return;
  cancelAnimationFrame(quadro);
  restante -= performance.now() - marca;
  reta(null);
  $('pausa').returnValue = '';
  $('pausa').showModal();
  publicar();
}
$('pausa').onclose = () => { if ($('pausa').returnValue === 'terminar') return acabou(); correr(); publicar(); };
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pausar(); else if (rodada) manterAcesa(true);
});

function acabou() {
  cancelAnimationFrame(quadro);
  reta(null);
  sons.fim();
  manterAcesa(false);
  // A carta que ficou na mão entra como pulada; o resumo deixa corrigir se acertaram no último segundo.
  rodada.cartas.push({ ...atual, res: 'pulou', juiz: false });
  partida.rodadas.push(rodada);
  rodada = null;
  salvar();
  resumo();
}

// ---------- Resumo ----------
function resumo() {
  const ultima = partida.rodadas.at(-1);
  $('resumo-titulo').textContent = `Fim da rodada: ${partida.times[ultima.time]}`;
  $('resumo-dica').textContent = 'Marcou errado? Toque na carta para trocar o resultado.';
  $('resumo-cartas').replaceChildren(...ultima.cartas.map((c) => {
    const b = el('button', { type: 'button' });
    const pintar = () => {
      const [nome, ic] = RES[c.res], texto = c.res === 'pulou' && !partida.pular ? 'Sem ponto' : nome;
      b.dataset.res = c.res;
      b.replaceChildren(el('span', { textContent: c.resposta }), el('span', { className: 'res' }, icone(ic), texto));
    };
    b.onclick = () => {
      const ordem = Object.keys(RES);
      c.res = ordem[(ordem.indexOf(c.res) + 1) % 3];
      pintar(); salvar(); atualizarSeguir();
    };
    pintar();
    return el('li', {}, b);
  }));
  atualizarSeguir();
  mostrar('resumo');
}
function atualizarSeguir() {
  pintarPlacar();
  const acabouTudo = terminou(partida.rodadas, partida.meta);
  $('encerrar').hidden = acabouTudo;
  $('seguir').textContent = acabouTudo ? 'Ver resultado' : 'Próxima rodada';
  publicar();
}

// ---------- Fim ----------
function fim() {
  const [a, b] = pintarPlacar();
  const venceu = a === b ? null : a > b ? 0 : 1;
  $('fim-titulo').textContent = venceu === null ? 'Deu empate' : `Vitória: ${partida.times[venceu]}`;
  const n = partida.rodadas.length;
  $('fim-texto').textContent = n === 1 ? 'Partida de uma rodada.' : `Partida de ${n} rodadas.`;
  if (venceu !== null) $('fim').querySelectorAll('.placar > div').forEach((d, i) => d.classList.add(i === venceu ? 'vencedor' : 'perdedor'));
  partida = null;
  salvar();
  sons.vitoria();
  mostrar('fim');
}

// ---------- Sala: juiz de cada time, placar e cronômetro para todos ----------
const ultimaRodada = () => rodada ?? (document.body.dataset.tela === 'resumo' ? partida.rodadas.at(-1) : null);
const marcadaPeloJuiz = (r) => r.cartas.findLastIndex((c) => c.res === 'naopode' && c.juiz);
// A carta só vai com a rodada correndo, e o servidor a entrega apenas ao juiz do time adversário.
function estado() {
  const tela = document.body.dataset.tela, r = ultimaRodada();
  const fase = rodada ? ($('pausa').open ? 'pausa' : 'jogo') : ['passar', 'resumo', 'fim'].includes(tela) ? tela : 'espera';
  const parada = fase !== 'espera' ? naTela
    : partida && tela !== 'config' ? { times: partida.times, pontos: placar(partida.rodadas) } : { times: config.times, pontos: [0, 0] };
  return { fase, ...parada, carta: fase === 'jogo' ? { resposta: atual.resposta, proibidas: atual.proibidas } : undefined, time: r ? r.time : (partida?.rodadas.length ?? 0) % 2, numero, pedido: fase === 'jogo' && pedido, duracao: (partida?.tempo ?? 0) * 1000, desfazer: !!r && marcadaPeloJuiz(r) >= 0,
    restante: Math.round(fase === 'jogo' ? restante - (performance.now() - marca) : restante ?? 0) };
}
let apagarAviso;
function avisar(texto) {
  clearTimeout(apagarAviso);
  $('aviso').textContent = texto;
  apagarAviso = setTimeout(() => { $('aviso').textContent = ''; }, 2200);
}
function comando({ tipo, time, numero: carta }) {
  const r = ultimaRodada();
  if (!r || time !== 1 - r.time) return; // só o time adversário fiscaliza
  if (tipo === 'naopode') { if (rodada && carta === numero) responder('naopode', true); return; }
  if (tipo !== 'desfazer') {
    if (!rodada || !pedido || carta !== numero) return;
    if (tipo === 'pular') return responder('pulou', true);
    pedir(false);
    avisar('O juiz não deixou pular.');
    return publicar();
  }
  const i = marcadaPeloJuiz(r);
  if (i < 0) return;
  const texto = `${partida.times[time]} desfez o “Não pode”.`;
  if (rodada) { desfazer(i); return avisar(texto); }
  r.cartas[i].res = 'pulou';
  salvar(); resumo();
  $('resumo-dica').textContent = texto;
}
function pintarSala() {
  const { codigo, link, situacao, juizes, total } = sala;
  if (rodada && pedido && !juizAdversario()) { pedir(false); avisar('O juiz saiu da sala. Toque em Pular de novo.'); publicar(); }
  for (const b of document.querySelectorAll('[data-sala]')) b.textContent = codigo ? `Sala ${codigo}` : 'Abrir sala';
  if (codigo) guardado.gravar('np-sala', { codigo, chave: sala.chave }); else guardado.gravar('np-sala', null);
  const aberta = situacao === 'aberta';
  $('sala-titulo').textContent = aberta ? 'Entre com o outro celular' : situacao === 'abrindo' ? 'Abrindo a sala…' : 'Sala sem conexão';
  $('sala-texto').textContent = aberta ? 'Aponte a câmera para o QR Code ou toque em “Entrar em uma sala” e digite o código.'
    : situacao === 'abrindo' ? 'Pode levar até um minuto se o servidor estiver dormindo.'
      : 'Não consegui falar com o servidor da sala. Continuo tentando. O jogo neste aparelho funciona normalmente.';
  $('sala-convite').hidden = !aberta;
  if (!aberta) return;
  $('sala-codigo').textContent = codigo;
  if ($('sala-qr').dataset.link !== link) {
    const m = qr(link);
    $('sala-qr').dataset.link = link;
    $('sala-qr').setAttribute('viewBox', `-4 -4 ${m.length + 8} ${m.length + 8}`);
    $('sala-qr').firstElementChild.setAttribute('d', m.flatMap((l, y) => l.map((preto, x) => (preto ? `M${x} ${y}h1v1h-1z` : ''))).join(''));
  }
  const { times } = estado();
  $('sala-lideres').replaceChildren(...times.map((nome, i) => el('li', { className: i ? 'amarelo' : 'azul' },
    el('span', { textContent: nome }), el('b', { textContent: !juizes[i] ? 'Falta o juiz' : juizes[i].presente ? `Juiz: ${juizes[i].nome}` : `${juizes[i].nome} saiu` }))));
  $('sala-vendo').textContent = total ? `${total} ${total === 1 ? 'celular' : 'celulares'} na sala` : 'Ninguém entrou ainda.';
}
configurar({ estado, comando, mudou: pintarSala });
for (const b of document.querySelectorAll('[data-sala]')) b.onclick = () => { if (!sala.codigo) abrir(); pintarSala(); $('sala').showModal(); };
$('sala').onclose = () => { if ($('sala').returnValue === 'fechar') fechar(); $('sala').returnValue = ''; };

// ---------- Botões e teclado ----------
$('nova').onclick = abrirConfig;
$('continuar').onclick = () => (partida.rodadas.length ? resumo() : passar());
$('abrir-regras').onclick = () => $('regras').showModal();
$('config-voltar').onclick = inicio;
$('pronto').onclick = comecarRodada;
$('acertou').onclick = () => responder('acertou');
$('naopode').onclick = () => responder('naopode');
$('pular').onclick = pular;
$('pausar').onclick = pausar;
$('desfazer').onclick = () => desfazer();
$('seguir').onclick = () => (terminou(partida.rodadas, partida.meta) ? fim() : passar());
$('encerrar').onclick = () => { $('confirmar').returnValue = ''; $('confirmar').showModal(); };
$('confirmar').onclose = () => { if ($('confirmar').returnValue === 'sim') fim(); };
$('revanche').onclick = novaPartida;
$('mudar').onclick = abrirConfig;
addEventListener('keydown', (e) => {
  if (!rodada || e.repeat || e.metaKey || e.ctrlKey || e.altKey || $('pausa').open) return;
  if (e.key === 'Escape') { e.preventDefault(); return pausar(); }
  if (e.key.toLowerCase() === 'z') return desfazer();
  if (e.key.toLowerCase() === 'p') return pular();
  const res = { a: 'acertou', n: 'naopode' }[e.key.toLowerCase()];
  if (res) responder(res);
});

inicio();
const salaSalva = guardado.ler('np-sala', null);
if (salaSalva) abrir(salaSalva);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
