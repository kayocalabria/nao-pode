import { TEMAS, TEMPO, METAS, normal, lerCartas, montarBaralho, placar, terminou, nomesDe, dividir, menorTime } from './jogo.js';
import { sala, configurar, abrir, fechar, publicar, mandarTimes } from './sala.js';
import { SERVIDOR } from './endereco.js';
import { qr } from './qr.js';
import { pintarCarta, ajustar, icone, el, RES, nomeRes, pintarResultado, linhaCarta, titulo } from './carta.js';
import { reta, FINAL } from './alerta.js';
import { abrirJanela, abrirTime, listaDoTime } from './janelas.js';

const $ = (id) => document.getElementById(id);
const calmo = matchMedia('(prefers-reduced-motion: reduce)');

// ---------- Memória no aparelho ----------
const guardado = {
  ler(chave, padrao) { try { return JSON.parse(localStorage.getItem(chave)) ?? padrao; } catch { return padrao; } },
  gravar(chave, valor) { try { localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* sem espaço ou aba privada: o jogo segue sem memória */ } },
};
const config = { times: ['Time Azul', 'Time Amarelo'], tempo: 60, meta: 20, temas: ['geral'], formacao: 'livre', lista: [], pular: false, permissao: true, som: true, ...guardado.ler('np-config', {}) };
const vistas = new Set(guardado.ler('np-vistas', []));
let eu = null; // { nome, time } de quem joga com este aparelho; null = só controla o jogo
let partida = guardado.ler('np-partida', null); // { times, tempo, meta, temas, pular, permissao, dicas, rodadas, passando, andamento }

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
    if (!trava || trava.released) trava = await navigator.wakeLock?.request('screen');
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
  if (tela !== 'inicio' && !history.state?.np) history.pushState({ np: true }, '');
  publicar();
}
let naTela = { times: config.times, pontos: [0, 0] }; // último placar mostrado, para a sala
function pintarPlacar() {
  const pontos = placar(partida.rodadas);
  if (rodada) placar([rodada]).forEach((n, i) => { pontos[i] += n; });
  for (const alvo of document.querySelectorAll('[data-placar]')) {
    alvo.replaceChildren(...partida.times.map((nome, i) => {
      const b = el('button', { type: 'button', className: i ? 'amarelo' : 'azul', onclick: () => abrirTime(dadosTimes(), i) }, el('span', { textContent: nome }), el('b', { textContent: pontos[i] }));
      b.setAttribute('aria-label', `${nome}: ${pontos[i]}. Ver integrantes`);
      return b;
    }));
  }
  naTela = { times: partida.times, pontos };
  return pontos;
}
function inicio() {
  $('continuar').hidden = !partida;
  mostrar('inicio');
}
function menu() {
  inicio();
  if (history.state?.np) { voltando = true; history.back(); } // gasta a entrada criada ao sair do menu
}
// Botão voltar do celular: fecha a janela aberta, pausa a rodada ou leva ao menu, em vez de sair do site.
let voltando = false;
addEventListener('popstate', () => {
  if (!voltando) {
    const janela = [...document.querySelectorAll('dialog[open]')].at(-1);
    if (janela) janela.close(janela.id === 'pausa' ? 'menu' : '');
    else if (rodada) pausar();
    else if (document.body.dataset.tela !== 'inicio') inicio();
  }
  voltando = false;
  if (document.body.dataset.tela !== 'inicio' && !history.state?.np) history.pushState({ np: true }, '');
});
function confirmar(texto, detalhe, sim, nao, acao) {
  $('confirmar-titulo').textContent = texto;
  $('confirmar-texto').textContent = detalhe;
  $('confirmar-sim').textContent = sim;
  $('confirmar-nao').textContent = nao;
  $('confirmar').returnValue = '';
  $('confirmar').onclose = () => { if ($('confirmar').returnValue === 'sim') acao(); };
  $('confirmar').showModal();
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
  temasConfig.marcar(config.temas);
  document.querySelector(`[name=meta][value="${config.meta}"]`).checked = true;
  pintarConfig();
  mostrar('config');
}
// A mesma lista serve à partida nova e aos ajustes durante a partida.
function listaTemas(alvo, mudou) {
  const caixas = TEMAS.map(({ id }) => el('input', { type: 'checkbox', value: id }));
  const ids = () => caixas.filter((c) => c.checked).map((c) => c.value);
  alvo.append(...TEMAS.map(({ id, nome, adulto }, i) => {
    const caixa = caixas[i], qtd = el('span', { className: 'qtd' });
    carregando.then(() => { qtd.textContent = cartas[id].length; }, () => {});
    caixa.addEventListener('change', () => {
      if (!adulto || !caixa.checked) return mudou(ids());
      caixa.checked = false;
      $('maiores').returnValue = '';
      $('maiores').onclose = () => { caixa.checked = $('maiores').returnValue === 'sim'; mudou(ids()); };
      $('maiores').showModal();
    });
    return el('label', {}, adulto ? el('span', { className: 'selo', textContent: '18', ariaHidden: 'true' }) : icone(`t-${id}`),
      el('span', { className: 'nome', textContent: nome }), qtd, caixa);
  }));
  return { ids, marcar(lista) { for (const c of caixas) c.checked = lista.includes(c.value); } };
}
const temasConfig = listaTemas($('lista-temas'), (ids) => { config.temas = ids; pintarConfig(); });
$('metas').append(...METAS.map((m) => {
  const r = el('input', { type: 'radio', name: 'meta', value: m });
  r.addEventListener('change', () => { config.meta = m; pintarConfig(); });
  return el('label', {}, r, m ? String(m) : 'Sem limite');
}));
carregando.catch(() => {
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
$('form').onsubmit = (e) => { e.preventDefault(); if (!config.temas.length) return;
  if (!partida?.rodadas.length && !partida?.andamento) return novaPartida();
  const [a, b] = placar(partida.rodadas);
  confirmar('Apagar a partida em andamento?', `${partida.times[0]} ${a}, ${partida.times[1]} ${b}. Começar outra apaga esse placar.`, 'Apagar e começar', 'Voltar', novaPartida);
};

// ---------- Ajustes durante a partida ----------
const temasPartida = listaTemas($('ajustes-temas'), pintarAjustes);
function pintarAjustes() {
  const falta = !temasPartida.ids().length;
  $('ajustes-salvar').disabled = falta;
  $('ajustes-salvar').textContent = falta ? 'Escolha pelo menos um tema' : 'Salvar';
  $('ajustes-permissao').parentElement.hidden = !$('ajustes-pular').checked;
}
function abrirAjustes() {
  temasPartida.marcar(partida.temas);
  $('ajustes-pular').checked = partida.pular;
  $('ajustes-permissao').checked = partida.permissao;
  pintarAjustes();
  $('ajustes').returnValue = '';
  abrirJanela($('ajustes'));
}
function salvarAjustes() {
  const temas = temasPartida.ids();
  if (!temas.length) return;
  if (temas.join() !== partida.temas.join()) baralho = []; // a próxima carta já sai dos temas novos
  const novo = { temas, pular: $('ajustes-pular').checked, permissao: $('ajustes-permissao').checked };
  Object.assign(partida, novo);
  Object.assign(config, novo); // a revanche continua com o que vale agora
  guardado.gravar('np-config', config);
  salvar(); publicar();
}
$('ajustes-pular').onchange = pintarAjustes;
$('ajustes').onclose = () => { if ($('ajustes').returnValue === 'sim') salvarAjustes(); };
for (const b of document.querySelectorAll('[data-ajustes]')) b.onclick = abrirAjustes;

// ---------- Partida ----------
let rodada = null; // { time, cartas: [{ resposta, proibidas, res, juiz }] }
let numero = 0; // muda a cada carta mostrada: um toque atrasado do juiz não vale para a carta seguinte
let atual, restante, marca, quadro, ultimoToque = 0;
let dicador = null; // quem dá as dicas no próprio celular nesta rodada; null = neste aparelho
let fiscalAqui = false; // com o dicador em outro celular e sem juiz adversário na sala, este aparelho fiscaliza
let trocaPedido = 0;
let pedido = false; // esperando o juiz adversário deixar pular a carta atual

async function novaPartida() {
  try { await carregando; } catch { return; }
  const { times, tempo, meta, temas, pular, permissao } = config;
  partida = { times: [...times], tempo, meta, temas: [...temas], pular, permissao, dicas: {}, rodadas: [] };
  baralho = [];
  trocas = [];
  salvar();
  passar();
}
const salvar = () => { guardado.gravar('np-partida', partida); guardado.gravar('np-vistas', [...vistas]); };

const daVez = () => partida.rodadas.length % 2;
const doTime = (time) => (sala.situacao === 'aberta' ? sala.pessoas.filter((p) => p.time === time) : []);
// Sem escolha do time, a carta vai para o juiz dele, para quem joga com este aparelho ou para o primeiro que entrou; sem ninguém na sala, fica aqui.
function dicadorDe(time) {
  const todos = doTime(time), n = partida.dicas?.[time];
  if (n === null) return null;
  return todos.find((p) => p.n === n) ?? todos.find((p) => p.n === sala.juizes[time]?.n) ?? (eu?.time === time ? null : todos[0] ?? null);
}
function escolherDicador(time, n) {
  (partida.dicas ??= {})[time] = n;
  salvar(); pintarPassar(); publicar();
}
let opcoes = '';
function pintarPassar() {
  const time = daVez(), d = dicadorDe(time), todos = doTime(time), chave = JSON.stringify([todos, eu, time]);
  titulo($('passar-titulo'), `${partida.times[time]}, é a sua vez`);
  const fiscal = juizAdversario(time) ? '' : !eu ? ` Este aparelho fiscaliza: deixe com alguém do ${partida.times[1 - time]}.`
    : eu.time === time ? ` Falta um juiz na sala: ${partida.times[1 - time]}.` : ` ${eu.nome}, você fiscaliza por aqui.`;
  $('passar-texto').textContent = d ? `A carta vai para o celular de ${d.nome}, que começa a rodada por lá.${fiscal}`
    : `${eu?.time === time ? `${eu.nome}, você dá as dicas.` : 'Entregue o aparelho para quem vai dar as dicas.'} São ${partida.tempo} segundos.`;
  $('pronto').hidden = !!d;
  $('escolha').hidden = !todos.length;
  if (chave !== opcoes) { // não redesenha com a lista aberta
    opcoes = chave;
    $('dicador').replaceChildren(...todos.map((p) => new Option(p.nome, p.n)), new Option(eu?.time === time ? `${eu.nome} (este aparelho)` : 'Este aparelho', ''));
  }
  $('dicador').value = d?.n ?? '';
}
$('dicador').onchange = (e) => escolherDicador(daVez(), e.target.value ? Number(e.target.value) : null);
function passar() {
  partida.passando = true;
  salvar();
  pintarPlacar();
  pintarPassar();
  if (sala.codigo) manterAcesa(true); // com a tela apagada, os outros celulares ficariam sem resposta
  mostrar('passar', String(daVez()));
}

async function comecarRodada() {
  ligarAudio();
  try { await carregando; } catch { return; }
  if (document.body.dataset.tela !== 'passar') return; // dois toques em "Estou pronto"
  rodada = { time: daVez(), cartas: [] };
  dicador = dicadorDe(rodada.time);
  // Decidido uma vez por rodada: se o juiz cair no meio, a carta não pode surgir aqui na frente de quem adivinha.
  // Quem joga com este aparelho no time da vez também está adivinhando: a carta não aparece para ele.
  fiscalAqui = !!dicador && !juizAdversario() && eu?.time !== rodada.time;
  restante = partida.tempo * 1000;
  mostrar('jogo', String(rodada.time));
  pintarPlacar();
  virar();
  correr();
  manterAcesa(true);
}
// A cada carta e a cada pausa: recarregar a página ou o celular fechar a aba não perde a rodada.
function guardarRodada() {
  partida.andamento = { ...rodada, atual, restante, dicador, fiscalAqui };
  salvar();
}
async function retomar() {
  try { await carregando; } catch { return; }
  if (rodada || document.body.dataset.tela !== 'inicio') return; // dois toques em "Continuar partida"
  const a = partida.andamento;
  rodada = { time: a.time, cartas: a.cartas };
  ({ dicador, fiscalAqui, restante } = a);
  mostrar('jogo', String(rodada.time));
  pintarPlacar();
  virar(a.atual);
  pintarRelogio(Math.ceil(restante / 1000));
  marca = performance.now();
  pausar();
  manterAcesa(true);
}
function virar(carta = comprar()) {
  atual = carta;
  guardarRodada();
  numero++;
  $('desfazer').disabled = !rodada.cartas.length;
  pedir(false);
  if (!$('carta').hidden) pintarCarta($('carta'), atual);
  publicar();
}
addEventListener('resize', () => { if (rodada && !$('carta').hidden) ajustar($('carta')); });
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
  if ($('carta').hidden) return;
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
// Ver os integrantes não para a rodada: os outros celulares continuam marcando.
const ocupado = () => document.querySelector('dialog[open]:not(#integrantes)');
function pedir(sim) {
  pedido = sim;
  pintarControles();
  $('pular').setAttribute('aria-disabled', sim);
  $('pular-texto').textContent = sim ? 'Pedindo' : 'Pular';
}
function pintarControles() {
  const longe = !!dicador, soPlacar = longe && !fiscalAqui, pede = fiscalAqui && pedido;
  if ($('deixar').hidden === pede) trocaPedido = performance.now();
  $('carta').hidden = soPlacar;
  $('longe').hidden = !soPlacar;
  $('longe').firstElementChild.textContent = longe ? `${dicador.nome} dá as dicas no próprio celular` : '';
  $('acertou').hidden = longe;
  $('naopode').hidden = soPlacar;
  $('pular').hidden = longe || !partida.pular;
  $('desfazer').hidden = soPlacar || pede;
  $('pausar').hidden = pede;
  $('deixar').hidden = $('negar').hidden = !pede;
  $('trazer').hidden = !longe || doTime(rodada.time).some((p) => p.n === dicador.n);
  if (longe) $('trazer').textContent = `${dicador.nome} saiu. Dar as dicas aqui`;
}
const juizAdversario = (time = rodada.time) => sala.situacao === 'aberta' && !!sala.juizes[1 - time]?.presente;
// Sem juiz adversário na sala não há a quem pedir: pula direto, como num aparelho só.
function pular() {
  if (!rodada || !partida.pular || pedido) return;
  if (!partida.permissao || !(fiscalAqui || juizAdversario())) return responder('pulou');
  if (ocupado() || performance.now() - ultimoToque < 350) return;
  pedir(true);
  if (fiscalAqui) avisar(`${partida.times[rodada.time]} quer pular`);
  publicar();
}
function responder(res, juiz = false) {
  const agora = performance.now();
  if (!rodada || ocupado() || (!juiz && agora - ultimoToque < 350)) return; // toque duplo não conta duas cartas
  ultimoToque = juiz ? agora + 850 : agora; // se os dois marcarem a mesma falta, o toque daqui não cai na carta nova
  rodada.cartas.push({ ...atual, res, juiz: juiz && res === 'naopode' });
  sons[res]();
  despedir(res);
  pintarPlacar();
  virar();
}
// Desfazer a última carta devolve a carta à mesa; uma mais antiga só perde o ponto.
function desfazer(i = rodada ? rodada.cartas.length - 1 : -1) {
  if (i < 0 || ocupado()) return;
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
  guardarRodada();
  $('pausa').returnValue = '';
  $('pausa').showModal();
  publicar();
}
$('pausa').onclose = () => {
  if ($('pausa').returnValue === 'terminar') return acabou();
  if ($('pausa').returnValue === 'menu') { rodada = dicador = null; fiscalAqui = pedido = false; return menu(); }
  correr(); publicar();
};
$('terminar').onclick = () => confirmar('Terminar a rodada agora?', `Ainda restam ${Math.max(1, Math.ceil(restante / 1000))} s. Os pontos feitos continuam valendo.`, 'Terminar', 'Voltar', () => $('pausa').close('terminar'));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pausar(); else if (rodada || sala.codigo) manterAcesa(true);
});

function acabou() {
  cancelAnimationFrame(quadro);
  reta(null);
  sons.fim();
  manterAcesa(!!sala.codigo);
  // A carta que ficou na mão entra como pulada; o resumo deixa corrigir se acertaram no último segundo.
  rodada.cartas.push({ ...atual, res: 'pulou', juiz: false });
  partida.rodadas.push(rodada);
  delete partida.andamento;
  trocas = [];
  rodada = dicador = null;
  fiscalAqui = false;
  salvar();
  resumo();
}

// ---------- Resumo ----------
let trocas = []; // pedidos dos juízes para mudar um resultado: { carta, res, time, nome }; só este aparelho decide
const repintar = [];
function pedirTroca({ numero: rodadaDe, carta, res, time, n }) {
  const c = partida.rodadas.at(-1).cartas[carta];
  if (rodadaDe !== numero || !c || !Object.hasOwn(RES, res) || c.res === res) return;
  trocas = trocas.filter((t) => t.carta !== carta || t.time !== time);
  trocas.push({ carta, res, time, nome: sala.pessoas.find((p) => p.n === n)?.nome ?? partida.times[time] });
  trocaPedido = performance.now();
  sons.pulou(); vibrar([60, 40, 60]);
  atualizarSeguir();
}
function responderTroca(t, sim) {
  if (performance.now() - trocaPedido < 500) return; // a lista acabou de mudar embaixo do dedo
  trocaPedido = performance.now();
  if (sim) {
    partida.rodadas.at(-1).cartas[t.carta].res = t.res;
    repintar[t.carta]();
    salvar();
  }
  trocas = trocas.filter((x) => (sim ? x.carta !== t.carta : x !== t));
  atualizarSeguir();
}
function pintarTrocas() {
  const { cartas } = partida.rodadas.at(-1), nome = (r) => nomeRes(r, partida.pular);
  $('trocas').replaceChildren(...trocas.map((t) => {
    const c = cartas[t.carta];
    return el('li', {}, el('p', { textContent: `${t.nome} (${partida.times[t.time]}) pede para trocar “${c.resposta}” de “${nome(c.res)}” para “${nome(t.res)}”.` }),
      el('div', { className: 'par' }, el('button', { className: 'placa preta', textContent: 'Recusar', onclick: () => responderTroca(t, false) }),
        el('button', { className: 'placa verde', textContent: 'Aprovar', onclick: () => responderTroca(t, true) })));
  }));
}
// Com pedido pendente, sair da tela perderia o ponto em discussão: leva até ele.
const seSemTrocas = (acao) => () => (trocas.length ? $('trocas').scrollIntoView({ block: 'center' }) : acao());
function resumo() {
  const ultima = partida.rodadas.at(-1);
  $('resumo-titulo').textContent = `Fim da rodada: ${partida.times[ultima.time]}`;
  partida.passando = false;
  salvar();
  $('resumo-cartas').replaceChildren(...ultima.cartas.map((c, i) => {
    const b = el('button', { type: 'button', className: 'res' });
    const pintar = () => { pintarResultado(b, c.res, partida.pular); b.setAttribute('aria-label', `${nomeRes(c.res, partida.pular)}. Tocar para trocar o resultado`); };
    b.onclick = () => {
      const ordem = Object.keys(RES);
      c.res = ordem[(ordem.indexOf(c.res) + 1) % 3];
      trocas = trocas.filter((t) => t.carta !== i);
      pintar(); salvar(); atualizarSeguir();
    };
    pintar();
    repintar[i] = pintar;
    return linhaCarta(c, b);
  }));
  atualizarSeguir();
  mostrar('resumo');
}
function atualizarSeguir() {
  pintarPlacar();
  const acabouTudo = terminou(partida.rodadas, partida.meta);
  $('encerrar').hidden = acabouTudo || !!trocas.length;
  pintarTrocas();
  $('seguir').textContent = trocas.length ? 'Ver pedido' : acabouTudo ? 'Ver resultado' : 'Próxima rodada';
  publicar();
}

// ---------- Fim ----------
function fim() {
  if (!partida) return; // já encerrada
  const [a, b] = pintarPlacar();
  const venceu = a === b ? null : a > b ? 0 : 1;
  titulo($('fim-titulo'), venceu === null ? 'Deu empate' : `Vitória: ${partida.times[venceu]}`);
  const n = partida.rodadas.length;
  $('fim-texto').textContent = n === 1 ? 'Partida de uma rodada.' : `Partida de ${n} rodadas.`;
  if (venceu !== null) $('fim').querySelectorAll('.placar > button').forEach((d, i) => d.classList.add(i === venceu ? 'vencedor' : 'perdedor'));
  partida = null;
  salvar();
  sons.vitoria();
  mostrar('fim');
}

// ---------- Sala: juiz de cada time, placar e cronômetro para todos ----------
const ultimaRodada = () => rodada ?? (document.body.dataset.tela === 'resumo' ? partida.rodadas.at(-1) : null);
const marcadaPeloJuiz = (r) => r.cartas.findLastIndex((c) => c.res === 'naopode' && c.juiz);
// A carta só vai com a rodada correndo, e o servidor a entrega apenas ao dicador e ao juiz do time adversário.
function estado() {
  const tela = document.body.dataset.tela, r = ultimaRodada();
  const fase = rodada ? ($('pausa').open ? 'pausa' : 'jogo') : ['passar', 'resumo', 'fim'].includes(tela) ? tela : 'espera';
  const parada = fase !== 'espera' ? naTela
    : partida && tela !== 'config' ? { times: partida.times, pontos: placar(partida.rodadas) } : { times: config.times, pontos: [0, 0] };
  const ultima = ['passar', 'resumo'].includes(fase) ? partida.rodadas.at(-1) : null;
  const historico = ultima ? { time: ultima.time, cartas: ultima.cartas.map(({ resposta, proibidas, res }) => ({ resposta, proibidas, res })) } : undefined;
  const quem = fase === 'passar' ? dicadorDe(daVez()) : dicador;
  return { fase, ...parada, historico, trocas: fase === 'resumo' ? trocas.map(({ carta, res, time }) => ({ carta, res, time })) : [], dicador: quem?.n, podePular: !!partida?.pular, volta: !!rodada?.cartas.length, carta: fase === 'jogo' ? { resposta: atual.resposta, proibidas: atual.proibidas } : undefined, time: r ? r.time : (partida?.rodadas.length ?? 0) % 2, principal: eu ?? undefined, formacao: modo(), lista: modo() === 'nomes' ? config.lista : undefined, numero, pedido: fase === 'jogo' && pedido, duracao: (partida?.tempo ?? 0) * 1000, desfazer: !!rodada && marcadaPeloJuiz(rodada) >= 0,
    restante: Math.round(fase === 'jogo' ? restante - (performance.now() - marca) : restante ?? 0) };
}
let apagarAviso;
function avisar(texto) {
  clearTimeout(apagarAviso);
  $('aviso').textContent = texto;
  apagarAviso = setTimeout(() => { $('aviso').textContent = ''; }, 2200);
}
function comandoDicador(tipo, carta) {
  if (tipo === 'pausar') return pausar();
  if (tipo === 'continuar') { if ($('pausa').open) { $('confirmar').close(); $('pausa').close('voltar'); } return; }
  if (carta !== numero) return;
  if (tipo === 'pular') return pular();
  if (tipo === 'desfazer') return desfazer();
  if (tipo === 'acertou' || tipo === 'naopode') responder(tipo);
}
function negarPulo() {
  pedir(false);
  avisar('O juiz não deixou pular.');
  publicar();
}
function comando(m) {
  const { tipo, time, numero: carta, n, para } = m;
  if (tipo === 'trocar') { if (document.body.dataset.tela === 'resumo') pedirTroca(m); return; }
  if (document.body.dataset.tela === 'passar' && time === daVez()) {
    if (tipo === 'dicador' && (para === null || doTime(time).some((p) => p.n === para))) escolherDicador(time, para);
    if (tipo === 'comecar' && dicadorDe(time)?.n === n) {
      if ($('ajustes').open) salvarAjustes();
      for (const d of document.querySelectorAll('dialog[open]')) d.close();
      comecarRodada();
    }
    return;
  }
  if (!rodada) return;
  if (dicador?.n === n && time === rodada.time) return comandoDicador(tipo, carta);
  if (time !== 1 - rodada.time) return; // só o time adversário fiscaliza
  if (tipo === 'naopode') { if (carta === numero) responder('naopode', true); return; }
  if (tipo === 'pular' || tipo === 'negar') {
    if (!pedido || carta !== numero) return;
    return tipo === 'pular' ? responder('pulou', true) : negarPulo();
  }
  if (tipo !== 'desfazer') return;
  const i = marcadaPeloJuiz(rodada);
  if (i < 0) return;
  desfazer(i);
  avisar(`${partida.times[time]} desfez o “Não pode”.`);
}
function pintarSala() {
  const { codigo, link, situacao, juizes, total } = sala;
  // O juiz adversário passou o posto para cá ou caiu: quem joga com este aparelho no time dele assume na hora.
  if (rodada && dicador && !fiscalAqui && eu?.time === 1 - rodada.time && !juizAdversario()) {
    fiscalAqui = true;
    pintarControles();
    pintarCarta($('carta'), atual);
  }
  if (rodada && pedido && !fiscalAqui && !juizAdversario()) { pedir(false); avisar('O juiz saiu da sala. Toque em Pular de novo.'); publicar(); }
  if (rodada) pintarControles();
  if (document.body.dataset.tela === 'passar') { pintarPassar(); publicar(); }
  if ($('formacao').open) pintarFormacao($('formacao-texto').textContent); // alguém entrou ou saiu
  for (const b of document.querySelectorAll('[data-sala]')) b.textContent = codigo ? `Sala ${codigo}` : 'Abrir sala';
  if (codigo) guardado.gravar('np-sala', { codigo, chave: sala.chave, eu }); else guardado.gravar('np-sala', null);
  const aberta = situacao === 'aberta', { times } = estado();
  $('eu-mudar').textContent = eu ? `Você: ${eu.nome}, ${times[eu.time]}. Trocar` : 'Jogar com este aparelho';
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
  $('sala-lideres').replaceChildren(...times.map((nome, i) => el('li', {}, el('button', { type: 'button', className: i ? 'amarelo' : 'azul', onclick: () => abrirTime(dadosTimes(), i) },
    el('span', { textContent: nome }), el('b', { textContent: !juizes[i]?.presente && eu?.time === i ? `Juiz: ${eu.nome}` : !juizes[i] ? 'Falta o juiz' : juizes[i].presente ? `Juiz: ${juizes[i].nome}` : `${juizes[i].nome} saiu` })))));
  $('sala-vendo').textContent = total ? `${total} ${total === 1 ? 'celular' : 'celulares'} na sala` : 'Ninguém entrou ainda.';
}
configurar({ estado, comando, mudou: pintarSala });
for (const b of document.querySelectorAll('[data-sala]')) b.onclick = () => {
  if (!sala.codigo) { abrir(); return perguntarEu(); }
  pintarSala(); abrirJanela($('sala'));
};
function perguntarEu() {
  const { times } = estado();
  $('eu-nome').value = eu?.nome ?? config.nome ?? '';
  const m = modo();
  $('eu-dica').textContent = { livre: 'Escreva seu nome e toque no seu time.', sorteio: 'Escreva seu nome e sorteie o time.', nomes: 'Toque no seu nome.' }[m];
  for (const b of document.querySelectorAll('[data-eu]')) if (b.dataset.eu) { b.textContent = times[b.dataset.eu]; b.hidden = m !== 'livre'; }
  $('eu-sortear').hidden = m !== 'sorteio';
  $('eu-nome').hidden = document.querySelector('[for=eu-nome]').hidden = m === 'nomes';
  $('eu-nomes').hidden = m !== 'nomes';
  $('eu-nomes').replaceChildren(...(m === 'nomes' ? config.lista : []).map(({ nome, time }) => el('button', { type: 'button', className: `papel ${time ? 'amarelo' : 'azul'}`, textContent: nome,
    disabled: sala.pessoas.some((p) => p.nome === nome), onclick: () => entrarEu({ nome, time }) })));
  abrirJanela($('eu'));
}
function entrarEu(novo) {
  eu = novo;
  if (eu) { config.nome = eu.nome; guardado.gravar('np-config', config); }
  $('eu').close();
  publicar();
}
function meuNome() {
  const nome = $('eu-nome').value.trim();
  if (!nome) { $('eu-dica').textContent = 'Falta o seu nome.'; $('eu-nome').focus(); }
  return nome;
}
$('eu-sortear').onclick = () => { const nome = meuNome(); if (nome) entrarEu({ nome, time: menorTime([0, 1].map((t) => doTime(t).length)) }); };
for (const b of document.querySelectorAll('[data-eu]')) b.onclick = () => {
  if (!b.dataset.eu) return entrarEu(null);
  const nome = meuNome();
  if (nome) entrarEu({ nome, time: Number(b.dataset.eu) });
};
$('eu-mudar').onclick = perguntarEu;
$('eu').onclose = () => { pintarSala(); if (sala.codigo && !rodada && !$('sala').open) abrirJanela($('sala')); };
const fecharSala = () => { eu = null; fechar(); };
$('sala').onclose = () => {
  const quer = $('sala').returnValue;
  $('sala').returnValue = '';
  if (quer !== 'fechar') return;
  if (!sala.total) return fecharSala();
  confirmar('Fechar a sala?', `${sala.total === 1 ? 'O celular conectado sai' : `Os ${sala.total} celulares conectados saem`} e o código ${sala.codigo} deixa de valer. A partida continua neste aparelho.`, 'Fechar sala', 'Manter aberta', fecharSala);
};
$('eu-nome').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }; // fecha o teclado e mostra os times

// ---------- Formação dos times ----------
// Sem nomes sorteados ainda, a sala funciona como "cada um escolhe".
const modo = () => (config.formacao === 'nomes' && !config.lista.length ? 'livre' : config.formacao);
const dadosTimes = () => ({ times: estado().times, pessoas: sala.pessoas, principal: eu, juizes: sala.juizes, lista: modo() === 'nomes' ? config.lista : [], comSala: sala.situacao === 'aberta' });
function pintarFormacao(aviso = '') {
  const m = config.formacao, na = sala.pessoas.length + !!eu, nomes = nomesDe($('nomes').value).length;
  document.querySelector(`[name=formacao][value=${m}]`).checked = true;
  $('por-nomes').hidden = m !== 'nomes';
  $('sortear').hidden = m === 'livre' || (m === 'sorteio' && na < 2);
  $('sortear').disabled = m === 'nomes' && nomes < 2;
  $('sortear').textContent = m === 'sorteio' ? 'Sortear quem já está na sala' : nomes < 2 ? 'Escreva pelo menos dois nomes' : config.lista.length ? 'Sortear de novo' : 'Sortear times';
  $('formacao-texto').textContent = aviso || (m !== 'nomes' && !sala.codigo ? 'Vale quando vocês abrirem a sala.' : '');
  const dados = dadosTimes(), tem = m === 'nomes' ? config.lista.length : na;
  $('formacao-times').replaceChildren(...(tem ? dados.times.flatMap((nome, i) => [el('h3', { textContent: nome }), listaDoTime(dados, i)]) : []));
}
// Leva os times sorteados a quem já está na sala e a quem joga com este aparelho.
async function aplicarTimes(timeDe) {
  const muda = sala.pessoas.map((p) => [p.n, timeDe(p) ?? p.time]);
  if (eu) eu = { ...eu, time: timeDe(eu) ?? eu.time };
  guardado.gravar('np-config', config);
  publicar();
  const ok = !muda.length || await mandarTimes(muda);
  if (ok) sala.pessoas = sala.pessoas.map((p) => ({ ...p, time: timeDe(p) ?? p.time }));
  pintarSala();
  pintarFormacao(ok ? 'Times sorteados.' : 'Não consegui avisar os outros celulares. Sorteie de novo.');
}
const timeNaLista = (p) => config.lista.find((l) => l.nome === p.nome)?.time;
$('sortear').onclick = async () => {
  if (config.formacao === 'nomes') {
    config.lista = dividir(nomesDe($('nomes').value)).map(([nome, time]) => ({ nome, time }));
    await aplicarTimes(timeNaLista);
  } else {
    const novo = new Map(dividir([...sala.pessoas.map((p) => p.n), ...(eu ? [null] : [])])); // null = quem joga com este aparelho
    await aplicarTimes((p) => novo.get(p.n ?? null));
  }
};
for (const r of document.querySelectorAll('[name=formacao]')) r.onchange = () => { config.formacao = r.value; guardado.gravar('np-config', config); pintarFormacao(); publicar(); };
$('nomes').oninput = () => pintarFormacao();
// Nomes escritos depois do sorteio entram no time com menos gente; os outros ficam onde estavam.
$('formacao').onclose = () => {
  if (config.formacao !== 'nomes') return;
  const nomes = nomesDe($('nomes').value);
  const lista = config.lista.filter((l) => nomes.includes(l.nome));
  if (lista.length === config.lista.length && lista.length === nomes.length) return;
  if (nomes.length < 2) lista.length = 0;
  else for (const nome of nomes) if (!lista.some((l) => l.nome === nome)) lista.push({ nome, time: menorTime([0, 1].map((t) => lista.filter((l) => l.time === t).length)) });
  config.lista = lista;
  aplicarTimes(timeNaLista);
};
for (const b of document.querySelectorAll('[data-formacao]')) b.onclick = () => {
  $('nomes').value = config.lista.map((l) => l.nome).join('\n');
  pintarFormacao();
  abrirJanela($('formacao'));
};

// ---------- Botões e teclado ----------
$('nova').onclick = abrirConfig;
$('continuar').onclick = () => (partida.andamento ? retomar() : partida.passando || !partida.rodadas.length ? passar() : resumo());
for (const b of document.querySelectorAll('[data-menu]')) b.onclick = menu;
$('config-voltar').onclick = menu;
$('pronto').onclick = comecarRodada;
$('acertou').onclick = () => responder('acertou');
$('naopode').onclick = () => responder('naopode');
$('pular').onclick = pular;
// "Deixar" e "Não deixar" tomam o lugar de "Desfazer" e "Pausar": um toque logo após a troca era para o botão anterior.
$('deixar').onclick = () => { if (performance.now() - trocaPedido >= 500) responder('pulou', true); };
$('negar').onclick = () => { if (performance.now() - trocaPedido >= 500) negarPulo(); };
$('trazer').onclick = () => {
  dicador = null; fiscalAqui = false;
  pedir(false);
  pintarCarta($('carta'), atual);
  publicar();
};
$('pausar').onclick = pausar;
$('desfazer').onclick = () => { if (performance.now() - trocaPedido >= 500) desfazer(); };
$('seguir').onclick = seSemTrocas(() => (terminou(partida.rodadas, partida.meta) ? fim() : passar()));
$('encerrar').onclick = seSemTrocas(() => confirmar('Encerrar a partida?', 'O placar atual vira o resultado final.', 'Encerrar', 'Continuar jogando', fim));
$('revanche').onclick = novaPartida;
$('mudar').onclick = abrirConfig;
addEventListener('keydown', (e) => {
  if (!rodada || e.repeat || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
  if (e.key === 'Escape') { e.preventDefault(); return pausar(); }
  const botao = $({ a: 'acertou', n: 'naopode', p: 'pular', z: 'desfazer' }[e.key.toLowerCase()]);
  if (botao && !botao.hidden) botao.click();
});

addEventListener('click', ligarAudio, { capture: true, once: true }); // a rodada pode começar por outro celular, sem toque aqui
inicio();
const salaSalva = guardado.ler('np-sala', null);
if (salaSalva) { eu = salaSalva.eu ?? null; abrir(salaSalva); }
if (SERVIDOR) fetch(`${SERVIDOR}acordar`, { mode: 'no-cors' }).catch(() => {}); // já vai acordando a sala enquanto a pessoa escolhe os temas
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  // Versão nova instalada: no menu, recarrega na hora em vez de só na próxima visita.
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (document.body.dataset.tela === 'inicio' && !document.querySelector('dialog[open]')) location.reload();
  });
  navigator.serviceWorker.register('sw.js');
}
