import { TEMAS, TEMPO, METAS, lerMeta, emPontos, normal, lerCartas, montarBaralho, placar, terminou, pontosDaRodada, oQueFalta, fimDaVez, nomesDe, dividir, menorTime, proximo } from './jogo.js';
import { sala, configurar, abrir, fechar, publicar, mandarTimes, mandarFiscal } from './sala.js';
import { qr } from './qr.js';
import { pintarCarta, despedir, ajustar, cortina, fecharCortina, icone, el, RES, nomeRes, pintarResultado, linhaCarta, titulo } from './carta.js';
import { reta, FINAL } from './alerta.js';
import { abrirJanela, abrirTime, integrantes, listaDoTime } from './janelas.js';
import { pintarTimes, pintarPapeis, pintarDoca, escolherPessoa } from './papeis.js';
import { acordar, pintarEspera } from './espera.js';
import { som, ligarAudio, tocar } from './som.js';

const $ = (id) => document.getElementById(id);

// ---------- Memória no aparelho ----------
const guardado = {
  ler(chave, padrao) { try { return JSON.parse(localStorage.getItem(chave)) ?? padrao; } catch { return padrao; } },
  gravar(chave, valor) { try { localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* sem espaço ou aba privada: o jogo segue sem memória */ } },
};
const config = { times: ['Time Azul', 'Time Amarelo'], tempo: 60, meta: 20, temas: ['geral'], formacao: 'livre', lista: [], pular: false, permissao: true, rodizio: true, som: true, ...guardado.ler('np-config', {}) };
const vistas = new Set(guardado.ler('np-vistas', []));
let eu = null; // { nome, time } de quem joga com este aparelho; null = só controla o jogo
let partida = guardado.ler('np-partida', null); // { times, tempo, meta, temas, pular, permissao, rodizio, dicas, ultima, rodadas, passando, andamento, fiscal }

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
som.ligado = config.som;
const vibrar = (p) => config.som && navigator.vibrate?.(p);
const sons = {
  ...tocar,
  acertou() { tocar.acertou(); vibrar(30); },
  naopode() { tocar.naopode(); vibrar([90, 40, 160]); },
  fim() { tocar.fim(); vibrar([200, 80, 200]); },
};
let trava;
async function manterAcesa(sim) {
  try {
    if (!sim) { await trava?.release(); trava = null; return; }
    if (!trava || trava.released) trava = await navigator.wakeLock?.request('screen');
  } catch { /* o navegador recusou: a tela só apaga no tempo normal */ }
}

// ---------- Telas ----------
let mudouTela = 0;
function mostrar(tela, cor = '') {
  if (document.body.dataset.tela !== tela) mudouTela = performance.now();
  if (tela !== 'resumo') fecharCortina();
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
// O segundo toque de um toque duplo cairia no botão que a tela nova pôs no mesmo lugar.
addEventListener('click', (e) => {
  if (performance.now() - mudouTela < 400) { e.preventDefault(); e.stopPropagation(); }
}, { capture: true });
let naTela = { times: config.times, pontos: [0, 0] }; // último placar mostrado, para a sala
function pintarPlacar() {
  const pontos = placar(partida.rodadas);
  if (rodada) placar([rodada]).forEach((n, i) => { pontos[i] += n; });
  const jogando = rodada?.time ?? (partida.passando ? daVez() : undefined);
  for (const alvo of document.querySelectorAll('[data-placar]')) pintarTimes(alvo, { times: partida.times, pontos, jogando }, (i) => abrirTime(dadosTimes(), i));
  naTela = { times: partida.times, pontos };
  return pontos;
}
// Um botão só para retomar: a partida, se houver; senão, a sala aberta.
function pintarInicio() {
  $('continuar').hidden = !partida && !sala.codigo;
  $('continuar').textContent = partida ? `Continuar partida${sala.codigo ? ` na sala ${sala.codigo}` : ''}` : `Voltar para a sala ${sala.codigo}`;
}
function inicio() {
  pintarInicio();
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
    else voltar();
  }
  voltando = false;
  if (document.body.dataset.tela !== 'inicio' && !history.state?.np) history.pushState({ np: true }, '');
});
// Na montagem da partida, voltar desfaz um passo; das outras telas, leva ao menu.
function voltar() {
  const tela = document.body.dataset.tela;
  if (tela === 'turma') abrirConfig(); else if (tela === 'config') mostrar('modo'); else if (tela !== 'inicio') inicio();
}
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
  $('permissao').parentElement.hidden = !config.pular || !sala.codigo;
  $('mais-resumo').textContent = [`${config.tempo} segundos`, config.meta ? emPontos(config.meta) : 'sem limite de pontos', config.pular ? 'pode pular' : 'sem pular'].join(' · ');
  pintarBotaoFormacao();
  $('comecar').setAttribute('aria-disabled', !config.temas.length);
  $('comecar').textContent = config.temas.length ? (sala.codigo ? 'Continuar' : 'Começar partida') : 'Escolha pelo menos um tema';
  guardado.gravar('np-config', config);
}
function abrirConfig() {
  $('time0').value = config.times[0];
  $('time1').value = config.times[1];
  for (const c of ['pular-sim', 'permissao', 'rodizio', 'som']) $(c).checked = config[c === 'pular-sim' ? 'pular' : c];
  temasConfig.marcar(config.temas);
  document.querySelector(`[name=meta][value="${METAS.includes(config.meta) ? config.meta : 'outra'}"]`).checked = true;
  $('meta-campo').hidden = METAS.includes(config.meta);
  $('meta-outra').value = config.meta || '';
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
$('metas').append(...[...METAS, 'outra'].map((m) => {
  const r = el('input', { type: 'radio', name: 'meta', value: m }), outra = m === 'outra';
  r.addEventListener('change', () => {
    config.meta = outra ? config.meta || 20 : m;
    $('meta-campo').hidden = !outra;
    if (outra) $('meta-outra').value = config.meta;
    pintarConfig();
  });
  return el('label', {}, r, outra ? 'Outro valor' : m ? String(m) : 'Sem limite');
}));
$('meta-outra').onfocus = (e) => e.target.select();
$('meta-outra').oninput = (e) => {
  const m = lerMeta(e.target.value);
  e.target.setAttribute('aria-invalid', !m);
  if (m) { config.meta = m; pintarConfig(); }
};
$('meta-outra').onblur = (e) => { e.target.value = config.meta || ''; e.target.removeAttribute('aria-invalid'); }; // vazio ou inválido: volta ao último que valia
$('meta-outra').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }; // fecha o teclado, sem começar a partida
carregando.catch(() => {
  $('lista-temas').prepend(el('p', { textContent: 'As cartas não carregaram. Confira a internet e recarregue a página.' }));
});
const mudarTempo = (d) => { config.tempo = Math.min(TEMPO.max, Math.max(TEMPO.min, config.tempo + d)); pintarConfig(); };
$('tempo-menos').onclick = () => mudarTempo(-TEMPO.passo);
$('tempo-mais').onclick = () => mudarTempo(TEMPO.passo);
$('pular-sim').onchange = (e) => { config.pular = e.target.checked; pintarConfig(); };
$('permissao').onchange = (e) => { config.permissao = e.target.checked; pintarConfig(); };
$('rodizio').onchange = (e) => { config.rodizio = e.target.checked; pintarConfig(); };
$('som').onchange = (e) => { config.som = som.ligado = e.target.checked; pintarConfig(); };
[0, 1].forEach((i) => {
  $(`time${i}`).oninput = (e) => { config.times[i] = e.target.value.trim() || ['Time Azul', 'Time Amarelo'][i]; pintarConfig(); };
});
$('form').onsubmit = (e) => {
  e.preventDefault();
  if (!config.temas.length) return;
  if (!sala.codigo) return iniciar();
  if (perguntei) mostrarTurma(); else perguntarEu(); // a janela leva para "Chame a turma" ao fechar
};
function iniciar() {
  if (!partida?.rodadas.length && !partida?.andamento) return novaPartida();
  const [a, b] = placar(partida.rodadas);
  confirmar('Apagar a partida em andamento?', `${partida.times[0]} ${a}, ${partida.times[1]} ${b}. Começar outra apaga esse placar.`, 'Apagar e começar', 'Voltar', novaPartida);
}

// ---------- Como vocês vão jogar? ----------
$('jogar').onclick = () => mostrar('modo');
$('modo-sala').onclick = () => { if (!sala.codigo) abrir(); abrirConfig(); }; // a sala abre por trás enquanto a pessoa escolhe
$('modo-um').onclick = () => {
  if (!sala.codigo) return abrirConfig();
  pedirParaFechar(() => abrirConfig());
};
// O miolo (QR Code, código e quem entrou) é o mesmo na montagem da partida e na janela aberta durante o jogo.
function mostrarTurma() {
  $('turma-corpo').append($('sala-miolo'));
  pintarSala();
  mostrar('turma');
}
$('turma-voltar').onclick = voltar;
$('turma-comecar').onclick = iniciar;

// ---------- Ajustes durante a partida ----------
const temasPartida = listaTemas($('ajustes-temas'), pintarAjustes);
function pintarAjustes() {
  const falta = !temasPartida.ids().length;
  $('ajustes-salvar').disabled = falta;
  $('ajustes-salvar').textContent = falta ? 'Escolha pelo menos um tema' : 'Salvar';
  $('ajustes-permissao').parentElement.hidden = !$('ajustes-pular').checked || !sala.codigo;
  $('ajustes-rodizio').parentElement.hidden = !sabeQuem();
}
function abrirAjustes() {
  temasPartida.marcar(partida.temas);
  $('ajustes-pular').checked = partida.pular;
  $('ajustes-permissao').checked = partida.permissao;
  $('ajustes-rodizio').checked = partida.rodizio !== false; // partida salva antes desta opção
  pintarAjustes();
  $('ajustes').returnValue = '';
  abrirJanela($('ajustes'));
}
function salvarAjustes() {
  const temas = temasPartida.ids();
  if (!temas.length) return;
  if (temas.join() !== partida.temas.join()) baralho = []; // a próxima carta já sai dos temas novos
  const novo = { temas, pular: $('ajustes-pular').checked, permissao: $('ajustes-permissao').checked, rodizio: $('ajustes-rodizio').checked };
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
  const { times, tempo, meta, temas, pular, permissao, rodizio } = config;
  partida = { times: [...times], tempo, meta, temas: [...temas], pular, permissao, rodizio, dicas: {}, ultima: [{}, {}], rodadas: [] };
  baralho = [];
  trocas = [];
  salvar();
  passar();
}
const salvar = () => { guardado.gravar('np-partida', partida); guardado.gravar('np-vistas', [...vistas]); };

const daVez = () => partida.rodadas.length % 2;
const doTime = (time) => (sala.situacao === 'aberta' ? sala.pessoas.filter((p) => p.time === time) : []);
// null = quem estiver com este aparelho. Sem escolha do time, vai quem deu as dicas há mais tempo.
function dicadorDe(time) {
  const todos = doTime(time), n = partida.dicas?.[time];
  if (n === null) return null;
  const vez = proximo([...(eu?.time === time ? ['aqui'] : []), ...todos.map((p) => p.n)], partida.ultima?.[time]);
  return todos.find((p) => p.n === n) ?? todos.find((p) => p.n === vez) ?? null;
}
// Um aparelho só com os nomes sorteados: a vez passa de nome em nome, e fiscaliza quem dará as dicas pelo outro time.
const listados = (time) => (!sala.codigo && modo() === 'nomes' ? config.lista.filter((p) => p.time === time).map(({ nome }) => ({ n: `nome:${nome}`, nome })) : []);
function daLista(time, n = partida.dicas?.[time]) {
  const gente = listados(time), vez = proximo(gente.map((p) => p.n), partida.ultima?.[time]);
  return gente.find((p) => p.n === n) ?? gente.find((p) => p.n === vez) ?? null;
}
function trocarNaLista(time, dicas) {
  const atual = dicas ? daLista(time) : daLista(time, partida.fiscal);
  escolherPessoa({ titulo: dicas ? 'Trocar quem dá as dicas' : 'Trocar quem fiscaliza', nomeTime: partida.times[time], time, gente: listados(time).filter((p) => p.n !== atual?.n) }, (p) => {
    if (dicas) return escolherDicador(time, p.n);
    partida.fiscal = p.n;
    salvar(); pintarPassar();
  });
}
// Guarda a sugestão mostrada: alguém entrando na sala não muda quem já está pronto para começar.
function fixarDicador(time) {
  partida.dicas ??= {};
  const nome = daLista(time);
  if (nome) { partida.dicas[time] = nome.n; return; }
  if (partida.dicas[time] !== undefined || (sala.codigo && sala.situacao !== 'aberta')) return; // sem conexão, a lista de pessoas está vazia
  const d = dicadorDe(time);
  if (d) partida.dicas[time] = d.n; else if (eu?.time === time) partida.dicas[time] = null;
}
function escolherDicador(time, n) {
  (partida.dicas ??= {})[time] = n;
  salvar(); pintarPassar(); publicar();
}
const fiscalDe = (time) => (juizAdversario(1 - time) ? sala.juizes[time] : eu?.time === time ? { n: null, nome: eu.nome } : null);
function trocarDicas() {
  if (listados(daVez()).length) return trocarNaLista(daVez(), true);
  const time = daVez(), d = dicadorDe(time), gente = doTime(time).filter((p) => p.n !== d?.n);
  if (d) gente.push({ n: null, nome: eu?.time === time ? `${eu.nome} (este aparelho)` : 'Quem estiver com este aparelho' });
  escolherPessoa({ titulo: 'Trocar quem dá as dicas', nomeTime: partida.times[time], time, gente }, (p) => { if (document.body.dataset.tela === 'passar') escolherDicador(time, p.n); });
}
// Quem fiscaliza é sempre do time adversário ao que está jogando.
function trocarFiscal() {
  if (listados(1 - daVez()).length) return trocarNaLista(1 - daVez(), false);
  const time = 1 - daVez(), f = fiscalDe(time), gente = doTime(time).filter((p) => p.n !== f?.n);
  if (eu?.time === time && f?.n) gente.push({ n: null, nome: `${eu.nome} (este aparelho)` });
  escolherPessoa({ titulo: 'Trocar quem fiscaliza', nomeTime: partida.times[time], time, gente }, async (p) => {
    if (!await mandarFiscal(time, p.n)) $('passar-texto').textContent = `Não deu para passar para ${p.nome}. Tente de novo.`;
  });
}
const quemDicas = (time) => dicadorDe(time) ?? (eu?.time === time ? eu : daLista(time)); // null: o jogo não sabe o nome
function pintarPassar() {
  const time = daVez(), rival = 1 - time, d = dicadorDe(time), porNome = !!(listados(0).length || listados(1).length), quem = quemDicas(time), fiscal = porNome ? daLista(rival, partida.fiscal) : fiscalDe(rival), emSala = sala.situacao === 'aberta' && !!(eu || sala.pessoas.length);
  $('passar-rodada').textContent = `Rodada ${partida.rodadas.length + 1}: é a vez do`;
  titulo($('passar-titulo'), partida.times[time]);
  $('passar-quem').textContent = d || quem === eu && eu ? `${quem.nome} vai dar as dicas` : `Entregue o aparelho para ${quem?.nome ?? 'quem vai dar as dicas'}`;
  const temOutro = (t) => (porNome ? listados(t).length > 1 : doTime(t).length);
  $('passar-papeis').hidden = !emSala && !porNome;
  if (emSala || porNome) pintarPapeis($('passar-papeis'), { nome: quem?.nome, time: partida.times[time], trocar: temOutro(time) && trocarDicas },
    { nome: fiscal?.nome, time: partida.times[rival], trocar: temOutro(rival) && trocarFiscal });
  const falta = fiscal?.n ? '' : !eu ? ` Este aparelho fiscaliza: deixe com alguém do ${partida.times[rival]}.` : eu.time === time ? ` Falta alguém do ${partida.times[rival]} na sala para fiscalizar.` : ` ${eu.nome}, você fiscaliza por aqui.`;
  $('passar-texto').textContent = d ? `${d.nome} começa a rodada no próprio aparelho.${falta}`
    : porNome ? `${fiscal?.nome ?? `Alguém do ${partida.times[rival]}`} fica ao lado e acompanha a carta. São ${partida.tempo} segundos.`
    : `A carta aparece neste aparelho. São ${partida.tempo} segundos.${emSala ? '' : ` Alguém do ${partida.times[rival]} fica ao lado, acompanha a carta e aperta “Não pode!” se ouvir uma palavra proibida.`}`;
  $('pronto').hidden = !!d;
  $('passar-espera').hidden = !d;
  $('passar-espera').textContent = d ? `Esperando ${d.nome} começar` : '';
}
function passar() {
  partida.passando = true;
  fixarDicador(daVez());
  salvar();
  pintarPlacar();
  pintarPassar();
  if (sala.codigo) manterAcesa(true); // com a tela apagada, os outros celulares ficariam sem resposta
  mostrar('passar', String(daVez()));
}

async function comecarRodada() {
  ligarAudio();
  try { await carregando; } catch { return; }
  if (document.body.dataset.tela !== 'passar') return; // dois toques em "Começar a rodada"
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
  $('quem').hidden = !fiscalAqui;
  if (longe) {
    const time = partida.times[rodada.time];
    $('quem').textContent = `${dicador.nome} está dando as dicas agora · ${time}`;
    const adivinha = eu?.time === rodada.time, agora = `${dicador.nome} está dando as dicas agora`;
    $('longe').firstElementChild.textContent = adivinha ? 'Adivinhe!' : agora;
    $('longe').lastElementChild.textContent = `${adivinha ? agora : time}. A carta aparece no aparelho de ${dicador.nome}, não neste.`;
  }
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
  despedir($('carta'), res);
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
  rodada.tempo = restante <= 0; // false: terminaram pela pausa
  const { time } = rodada;
  (partida.ultima ??= [{}, {}])[time][dicador?.n ?? daLista(time)?.n ?? 'aqui'] = partida.rodadas.length;
  if (partida.rodizio !== false) delete partida.dicas?.[time]; // a próxima vez do time sugere outra pessoa
  partida.rodadas.push(rodada);
  delete partida.andamento;
  delete partida.fiscal;
  trocas = [];
  rodada = dicador = null;
  fiscalAqui = false;
  salvar();
  resumo();
  const { tempo } = partida.rodadas.at(-1);
  cortina(tempo, partida.times[time], time);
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
  $('resumo-titulo').textContent = fimDaVez(ultima, partida.times);
  $('resumo-rodada').textContent = `Fim da rodada ${partida.rodadas.length}`;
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
    return linhaCarta(c, b, { aberta: c.res === 'naopode' }); // a falta é o que costuma dar discussão
  }));
  atualizarSeguir();
  mostrar('resumo');
}
function atualizarSeguir() {
  pintarPlacar();
  const acabouTudo = terminou(partida.rodadas, partida.meta);
  $('resumo-pontos').textContent = pontosDaRodada(partida.rodadas.at(-1), partida.times);
  $('resumo-falta').textContent = oQueFalta(partida.rodadas, partida.meta, partida.times);
  $('encerrar').hidden = acabouTudo || !!trocas.length;
  pintarTrocas();
  pintarSeguir();
  publicar();
}
function pintarSeguir() {
  const time = daVez(), quem = quemDicas(time);
  pintarDoca($('resumo-doca'), terminou(partida.rodadas, partida.meta) ? { sobre: 'Última rodada', nome: 'A partida acabou', botao: trocas.length ? 'Ver pedido de troca' : 'Ver resultado' }
    : { time, sobre: 'Agora é a vez do', nome: partida.times[time], quem: quem ? `${quem.nome} dá as dicas` : '', botao: trocas.length ? 'Ver pedido de troca' : 'Revisamos, passar a vez' });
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
    : partida && !['config', 'turma'].includes(tela) ? { times: partida.times, pontos: placar(partida.rodadas) } : { times: config.times, pontos: [0, 0] };
  const ultima = ['passar', 'resumo'].includes(fase) ? partida.rodadas.at(-1) : null;
  const historico = ultima ? { time: ultima.time, tempo: ultima.tempo, cartas: ultima.cartas.map(({ resposta, proibidas, res }) => ({ resposta, proibidas, res })) } : undefined;
  const quem = fase === 'passar' ? dicadorDe(daVez()) : dicador;
  const n = partida?.rodadas.length;
  return { fase, ...parada, rodada: fase === 'resumo' ? n : ['passar', 'jogo', 'pausa'].includes(fase) ? n + 1 : undefined, historico, trocas: fase === 'resumo' ? trocas.map(({ carta, res, time }) => ({ carta, res, time })) : [], dicador: quem?.n, segue: fase !== 'resumo' ? undefined : terminou(partida.rodadas, partida.meta) ? { fim: true } : { n: dicadorDe(daVez())?.n ?? null }, podePular: !!partida?.pular, volta: !!rodada?.cartas.length, carta: fase === 'jogo' ? { resposta: atual.resposta, proibidas: atual.proibidas } : undefined, time: r ? r.time : (partida?.rodadas.length ?? 0) % 2, principal: eu ?? undefined, formacao: modo(), lista: modo() === 'nomes' ? config.lista : undefined, numero, pedido: fase === 'jogo' && pedido, duracao: (partida?.tempo ?? 0) * 1000, desfazer: !!rodada && marcadaPeloJuiz(rodada) >= 0,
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
  avisar('Quem fiscaliza não deixou pular.');
  publicar();
}
function comando(m) {
  const { tipo, time, numero: carta, n, para } = m;
  if (document.body.dataset.tela === 'resumo') {
    if (tipo === 'trocar') pedirTroca(m);
    if (tipo === 'seguir' && carta === numero && n === dicadorDe(daVez())?.n && !trocas.length && !terminou(partida.rodadas, partida.meta)) passar();
    return;
  }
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
let naTurma; // quem já estava na lista: só quem chega agora entra com movimento
function pintarSala() {
  const { codigo, link, situacao, total } = sala;
  // O juiz adversário passou o posto para cá ou caiu: quem joga com este aparelho no time dele assume na hora.
  if (rodada && dicador && !fiscalAqui && eu?.time === 1 - rodada.time && !juizAdversario()) {
    fiscalAqui = true;
    pintarControles();
    pintarCarta($('carta'), atual);
  }
  if (rodada && pedido && !fiscalAqui && !juizAdversario()) { pedir(false); avisar('Quem fiscaliza saiu da sala. Toque em Pular de novo.'); publicar(); }
  if (rodada) pintarControles();
  if (document.body.dataset.tela === 'passar') { pintarPassar(); publicar(); }
  if (document.body.dataset.tela === 'resumo') { pintarSeguir(); publicar(); }
  if ($('formacao').open) pintarFormacao($('formacao-texto').textContent); // alguém entrou ou saiu
  for (const b of document.querySelectorAll('[data-sala]')) b.textContent = codigo ? `Sala ${codigo}` : 'Usar mais aparelhos';
  if (codigo) guardado.gravar('np-sala', { codigo, chave: sala.chave, eu, perguntei }); else guardado.gravar('np-sala', null);
  const aberta = situacao === 'aberta', { times } = estado();
  if (document.body.dataset.tela === 'inicio') pintarInicio();
  pintarBotaoFormacao();
  $('eu-mudar').textContent = eu ? `Você: ${eu.nome}, ${times[eu.time]}. Trocar` : 'Jogar com este aparelho';
  pintarAbertura();
  $('sala-convite').hidden = !aberta;
  if (!aberta) return;
  $('sala-codigo').textContent = codigo;
  if ($('sala-qr').dataset.link !== link) {
    const m = qr(link);
    $('sala-qr').dataset.link = link;
    $('sala-qr').setAttribute('viewBox', `-4 -4 ${m.length + 8} ${m.length + 8}`);
    $('sala-qr').firstElementChild.setAttribute('d', m.flatMap((l, y) => l.map((preto, x) => (preto ? `M${x} ${y}h1v1h-1z` : ''))).join(''));
  }
  const dados = dadosTimes(), gente = [0, 1].map((i) => integrantes(dados, i).map((p) => p.nome));
  const antes = naTurma, novo = (nome, i) => antes?.codigo === codigo && !antes.gente[i].includes(nome);
  naTurma = { codigo, gente };
  $('sala-times').replaceChildren(...times.map((nome, i) => el('li', {}, el('button', { type: 'button', className: i ? 'amarelo' : 'azul', onclick: () => abrirTime(dadosTimes(), i) },
    el('span', { textContent: nome }), el('b', {}, ...(gente[i].length ? gente[i].flatMap((p, j) => [j ? ', ' : '', el('em', { className: novo(p, i) ? 'chegou' : '', textContent: p })]) : ['Ninguém ainda']))))));
  const vazios = times.filter((_, i) => !gente[i].length);
  $('sala-vendo').textContent = [total ? `${total} ${total === 1 ? 'aparelho entrou' : 'aparelhos entraram'}.` : 'Nenhum outro aparelho entrou ainda.',
    vazios.length === 1 && `${vazios[0]} ainda está vazio.`, vazios.length === 2 && 'Os dois times estão vazios.', vazios.length && 'Dá para começar assim: quem faltar joga passando este aparelho.'].filter(Boolean).join(' ');
}
function pintarAbertura() {
  const { situacao } = sala;
  const [cima, texto] = situacao === 'abrindo' ? pintarEspera($('sala-espera'), sala.desde, 'Abrindo a sala…')
    : situacao === 'aberta' ? ['Chame a turma', 'Apontem a câmera para o QR Code ou toquem em “Entrar em uma sala” e digitem o código.']
      : ['Sala sem conexão', 'Não consegui falar com a sala. Continuo tentando. O jogo neste aparelho funciona normalmente.'];
  if (situacao !== 'abrindo') $('sala-espera').hidden = true;
  for (const t of document.querySelectorAll('[data-sala-titulo]')) if (t.textContent !== cima) t.textContent = cima;
  if ($('sala-texto').textContent !== texto) $('sala-texto').textContent = texto;
}
setInterval(() => { if (sala.situacao === 'abrindo') pintarAbertura(); }, 250);
configurar({ estado, comando, mudou: pintarSala });
for (const b of document.querySelectorAll('[data-sala]')) b.onclick = () => {
  if (!sala.codigo) { abrir(); return perguntarEu(); }
  abrirSala();
};
function abrirSala() {
  $('sala-corpo').append($('sala-miolo'));
  pintarSala(); abrirJanela($('sala'));
}
let perguntei = false; // já respondeu se joga com este aparelho nesta sala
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
  perguntei = true;
  for (const t of [0, 1]) if (partida?.dicas?.[t] === null) delete partida.dicas[t]; // quem dava as dicas por aqui pode ter mudado de time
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
$('eu').onclose = () => {
  pintarSala();
  if (!sala.codigo || rodada) return;
  if (document.body.dataset.tela === 'config') { if (perguntei) mostrarTurma(); } // fechou sem responder: continua onde estava
  else if (document.body.dataset.tela !== 'turma' && !$('sala').open) abrirSala();
};
const fecharSala = () => { eu = null; perguntei = false; fechar(); };
function pedirParaFechar(depois) {
  const acao = () => { fecharSala(); depois(); };
  if (!sala.total) return acao();
  confirmar('Fechar a sala?', `${sala.total === 1 ? 'O aparelho conectado sai' : `Os ${sala.total} aparelhos conectados saem`} e o código ${sala.codigo} deixa de valer.${partida ? ' A partida continua neste aparelho.' : ''}`, 'Fechar sala', 'Manter aberta', acao);
}
$('sala-fechar').onclick = () => pedirParaFechar(() => { $('sala').close(); if (document.body.dataset.tela === 'turma') abrirConfig(); });
$('eu-nome').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }; // fecha o teclado e mostra os times

// ---------- Formação dos times ----------
// Sem nomes sorteados ainda, a sala funciona como "cada um escolhe".
const modo = () => ((config.formacao === 'nomes' && !config.lista.length) || (config.formacao === 'sorteio' && !sala.codigo) ? 'livre' : config.formacao);
function pintarBotaoFormacao() {
  $('rodizio-campo').hidden = !sabeQuem();
  for (const b of document.querySelectorAll('[data-formacao]')) b.textContent = modo() === 'livre' ? 'Sortear times' : modo() === 'nomes' ? 'Sortear de novo ou mudar nomes' : 'Times sorteados na entrada. Mudar';
}
// Só dá para sugerir quem joga com a sala aberta ou com os nomes escritos.
const sabeQuem = () => !!sala.codigo || modo() === 'nomes';
const dadosTimes = () => ({ times: estado().times, pessoas: sala.pessoas, principal: eu, juizes: sala.juizes, lista: modo() === 'nomes' ? config.lista : [], comSala: sala.situacao === 'aberta' });
function pintarFormacao(aviso = '') {
  const m = config.formacao === 'sorteio' && !sala.codigo ? 'livre' : config.formacao, na = sala.pessoas.length + !!eu, nomes = nomesDe($('nomes').value).length;
  document.querySelector(`[name=formacao][value=${m}]`).checked = true;
  $('por-nomes').hidden = m !== 'nomes';
  $('sortear').hidden = m === 'livre' || (m === 'sorteio' && na < 2);
  $('sortear').disabled = m === 'nomes' && nomes < 2;
  $('sortear').textContent = m === 'sorteio' ? 'Sortear quem já está na sala' : nomes < 2 ? 'Escreva pelo menos dois nomes' : config.lista.length ? 'Sortear de novo' : 'Sortear times';
  $('formacao-texto').textContent = aviso;
  $('sorteio-opcao').hidden = !sala.codigo;
  $('livre-dica').textContent = sala.codigo ? 'A pessoa toca no time ao entrar na sala.' : 'Dividam-se como quiserem.';
  pintarBotaoFormacao();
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
  pintarFormacao(ok ? 'Times sorteados.' : 'Não consegui avisar os outros aparelhos. Sorteie de novo.');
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
$('continuar').onclick = () => (!partida ? (perguntei ? mostrarTurma() : abrirConfig()) : partida.andamento ? retomar() : partida.passando || !partida.rodadas.length ? passar() : resumo());
for (const b of document.querySelectorAll('[data-menu]')) b.onclick = menu;
$('config-voltar').onclick = voltar;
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
$('encerrar').onclick = seSemTrocas(() => confirmar('Encerrar a partida?', `${partida.rodadas.length % 2 ? `${partida.times[0]} jogou uma rodada a mais que ${partida.times[1]}. ` : ''}O placar atual vira o resultado final.`, 'Encerrar', 'Continuar jogando', fim));
$('revanche').onclick = novaPartida;
$('mudar').onclick = abrirConfig;
addEventListener('keydown', (e) => {
  if (!rodada || e.repeat || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
  if (e.key === 'Escape') { e.preventDefault(); return pausar(); }
  const botao = $({ a: 'acertou', n: 'naopode', p: 'pular', z: 'desfazer' }[e.key.toLowerCase()]);
  if (botao && !botao.hidden) botao.click();
});

addEventListener('click', ligarAudio, { capture: true, once: true }); // a rodada pode começar por outro celular, sem toque aqui
acordar(); // já vai acordando a sala enquanto a pessoa escolhe os temas
inicio();
const salaSalva = guardado.ler('np-sala', null);
if (salaSalva) { eu = salaSalva.eu ?? null; perguntei = salaSalva.perguntei ?? true; abrir(salaSalva); }

// ---------- Instalar ----------
let convite; // o Android e o Chrome entregam um convite; nos outros, só dá para explicar
const noIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // o iPad se apresenta como Mac
$('instalar').hidden = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); convite = e; });
addEventListener('appinstalled', () => { $('instalar').hidden = true; });
$('instalar').onclick = () => {
  if (convite) { convite.prompt(); convite = null; return; } // cada convite só vale uma vez
  const aparelho = noIOS ? 'ios' : /Android/.test(navigator.userAgent) ? 'android' : 'computador';
  for (const g of document.querySelectorAll('[data-guia]')) g.hidden = g.dataset.guia !== aparelho;
  abrirJanela($('guia'));
};
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  // Versão nova instalada: no menu, recarrega na hora em vez de só na próxima visita.
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (document.body.dataset.tela === 'inicio' && !document.querySelector('dialog[open]')) location.reload();
  });
  navigator.serviceWorker.register('sw.js');
}
