// Aparelho do convidado: placar e cronômetro para todos; carta e controles para quem dá as dicas; espelho da carta e botão "Não pode!" para quem fiscaliza (o juiz, no código).
import { reta, FINAL } from './alerta.js';
import { pintarCarta, despedir, ajustar, cortina, fecharCortina, el, RES, nomeRes, pintarResultado, linhaCarta, titulo } from './carta.js';
import { abrirJanela, abrirTime } from './janelas.js';
import { SERVIDOR } from './endereco.js';
import { pintarTimes, pintarPapeis, pintarDoca, escolherPessoa } from './papeis.js';
import { acordar, pintarEspera } from './espera.js';
import { codigoDe, temCamera, ler } from './leitor.js';
import { pontosDaRodada, fimDaVez } from './jogo.js';
import { som, ligarAudio, tocar, somDaMudanca } from './som.js';

const $ = (id) => document.getElementById(id);
const todos = (s) => document.querySelectorAll(s);
const FORA = ['inexistente', 'encerrada', 'cheia', 'repetida'];
const codigo = (new URLSearchParams(location.search).get('sala') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
const memoria = {
  ler() { try { return JSON.parse(localStorage.getItem('np-eu')) ?? {}; } catch { return {}; } },
  gravar() { try { localStorage.setItem('np-eu', JSON.stringify({ codigo, ...eu })); } catch { /* aba privada: vale só até fechar */ } },
};
const salvo = memoria.ler();
// time: 0 ou 1, 'ver' (só placar), 'sorteio' (esperando o servidor sortear) ou null (ainda não escolheu)
const eu = {
  id: salvo.codigo === codigo ? salvo.id : Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''),
  som: salvo.som ?? true, nome: salvo.nome ?? '', time: salvo.codigo === codigo ? salvo.time : null, juiz: salvo.codigo === codigo && salvo.juiz === true,
};
let e = null, chegou = 0, fonte, bloqueio = 0, troca = 0, espera, conectado = false, entrando = false;
const vibrar = (p) => eu.som && navigator.vibrate?.(p);

let faseNova = 0; // o segundo toque de um toque duplo cairia no botão da fase seguinte, que fica no mesmo lugar
let tentativa = 0;
// O id é o segredo deste aparelho: vai no corpo do pedido e volta um passe que abre uma conexão só.
async function conectar() {
  fonte?.close();
  const vez = ++tentativa, deNovo = () => setTimeout(() => vez === tentativa && conectar(), 2000);
  let passe;
  try {
    const r = await fetch(`${SERVIDOR}sala/${codigo}/passe`, { method: 'POST', body: JSON.stringify({ id: eu.id }) });
    if (vez !== tentativa) return;
    if (r.status === 404) { e = { fase: 'inexistente' }; pintar(); return deNovo(); }
    if (!r.ok) throw new Error(r.status);
    ({ passe } = await r.json());
  } catch { return vez === tentativa && caiu(deNovo); }
  if (vez !== tentativa) return;
  const f = fonte = new EventSource(`${SERVIDOR}sala/${codigo}/eventos?passe=${passe}`);
  f.onopen = () => { conectado = true; avisar(''); };
  f.onmessage = (ev) => {
    const novo = JSON.parse(ev.data), antes = e;
    e = novo; chegou = performance.now();
    if (antes?.fase !== e.fase) faseNova = chegou;
    if (['encerrada', 'repetida'].includes(e.fase)) f.close(); // sem isto, a reconexão trocaria o aviso por "não achei a sala" ou tomaria a vez da outra aba
    if (FORA.includes(e.fase)) return pintar();
    if (e.eu === null && (typeof eu.time === 'number' || eu.time === 'sorteio')) entrar(); // o servidor reiniciou ou a tela apagou: volta para o time
    if (e.eu !== null) { conferirTime(); conferirJuiz(); }
    saida = somDaMudanca(antes, e, rodadaMinha());
    tocar[saida]?.();
    if (antes?.fase === 'jogo' && e.fase === 'resumo') vibrar(600);
    // Meu pedido de troca saiu da lista: o aparelho principal respondeu.
    if (eu.juiz && antes?.fase === 'resumo' && e.fase === 'resumo' && antes.numero === e.numero) {
      const minhas = (x) => x.trocas.filter((t) => t.time === eu.time), agora = minhas(e);
      const saiu = minhas(antes).find((t) => !agora.some((x) => x.carta === t.carta));
      if (saiu) { avisar(e.historico.cartas[saiu.carta].res === saiu.res ? 'Troca aprovada' : 'Troca recusada', 2500); vibrar(60); }
    }
    // Se o meu time acabou de ganhar um ponto, trava o botão um instante: o toque seguinte cairia na carta nova.
    if (antes?.fase === 'jogo' && e.fase === 'jogo' && e.time === 1 - eu.time && e.pontos[eu.time] > antes.pontos[eu.time]) {
      clearTimeout(espera);
      bloquear(1200);
      if (eu.juiz) { avisar(`Ponto para ${e.times[eu.time]}`, 1800); vibrar(60); }
    }
    if (souDicador()) {
      const era = antes?.eu === e.eu && antes.dicador === e.eu && antes.time === e.time;
      if (!era || (antes.fase !== 'passar' && e.fase === 'passar')) vibrar([80, 60, 80]);
      if (antes?.fase === 'jogo' && e.fase === 'jogo') {
        if (e.numero !== antes.numero) cartaNova = performance.now();
        else if (antes.pedido && !e.pedido) avisar('Quem fiscaliza não liberou o pulo.', 2500);
        if (e.pontos[1 - e.time] > antes.pontos[1 - e.time]) { cartaNova = performance.now() + 700; avisar(`Não pode! Ponto para ${e.times[1 - e.time]}`, 1800); vibrar([90, 40, 160]); }
      }
    }
    pintar();
    if (['jogo', 'pausa'].includes(antes?.fase) && e.fase === 'resumo' && e.historico && eu.time !== null && eu.time !== 'sorteio') cortina(e.historico.tempo, e.times[e.historico.time], e.historico.time);
  };
  f.onerror = () => { f.close(); if (f === fonte) caiu(deNovo); };
}
function caiu(deNovo) {
  conectado = false;
  if (e && !FORA.includes(e.fase)) avisar('Sem conexão. Tentando de novo…');
  deNovo();
}
async function pedir(acao, dados) {
  try { return (await fetch(`${SERVIDOR}sala/${codigo}/${acao}`, { method: 'POST', body: JSON.stringify({ id: eu.id, ...dados }) })).ok; } catch { return false; }
}
async function entrar() {
  if (entrando) return;
  entrando = true;
  const ok = await pedir('entrar', { nome: eu.nome, time: eu.time === 'ver' ? null : eu.time, juiz: eu.juiz });
  entrando = false;
  if (ok) return;
  if (eu.time !== 'sorteio') return avisar('Não consegui entrar no time. Tentando de novo…', 3000);
  eu.time = null;
  avisar('Não consegui sortear. Tente de novo.', 3000);
  pintar();
}
// O time vem do sorteio: do servidor, ao entrar, ou do aparelho principal, que pode sortear todos de novo.
function conferirTime() {
  const time = pessoaDe(e.eu)?.time;
  if (time === undefined || time === eu.time || typeof eu.time === 'string' && eu.time !== 'sorteio' || (entrando && eu.time !== 'sorteio')) return;
  eu.time = time;
  eu.juiz = false;
  memoria.gravar();
  avisar(`Seu time: ${e.times[time]}`, 4000);
  vibrar([80, 60, 80]);
}
const fiscalDe = (time) => (e.juizes[time]?.presente ? e.juizes[time] : chefeDe(time) && { n: null, nome: chefeDe(time).nome });
const chefeDe = (time) => (e.principal?.time === time ? e.principal : null); // quem joga com o aparelho principal
const souDicador = () => typeof eu.time === 'number' && e.eu !== null && e.dicador === e.eu && e.time === eu.time;
// Só quem dá as dicas ou fiscaliza ouve cada carta e os segundos finais: a turma toda apitando junto seria barulho.
const rodadaMinha = () => souDicador() || (eu.juiz && e.time === 1 - eu.time);
let cartaNova = 0; // um toque logo após a troca de carta era para a anterior
function conferirJuiz() {
  const sou = e.juizes[eu.time]?.n === e.eu;
  if (sou === eu.juiz) return;
  eu.juiz = sou;
  memoria.gravar();
  if (sou) { avisar('Você fiscaliza o outro time', 3000); vibrar([80, 60, 80]); }
  else avisar(`${fiscalDe(eu.time)?.nome ?? 'Outra pessoa'} agora fiscaliza`, 3000);
}

function mostrar(tela, cor = '') {
  document.body.dataset.cor = cor;
  document.querySelector('meta[name=theme-color]').content = { 0: '#0b4fb3', 1: '#ffc20e' }[cor] ?? '#2b2e33';
  if (document.body.dataset.tela === tela && !$(tela).hidden) return;
  for (const s of todos('.tela')) s.hidden = s.id !== tela;
  document.body.dataset.tela = tela;
  if (tela === 'dica' || tela === 'botao') for (const d of todos('dialog[open]')) d.close(); // a carta não pode ficar atrás de uma janela
  scrollTo(0, 0);
  if (!document.querySelector('dialog[open]')) $(tela).querySelector('h1').focus({ preventScroll: true });
}
let apagar;
function avisar(texto, ms) {
  clearTimeout(apagar);
  $('aviso').textContent = texto;
  if (ms) apagar = setTimeout(() => { $('aviso').textContent = ''; }, ms);
}
function bloquear(ms) {
  bloqueio = performance.now() + ms;
  $('naopode').setAttribute('aria-disabled', 'true');
  setTimeout(() => { if (performance.now() >= bloqueio - 5) $('naopode').removeAttribute('aria-disabled'); }, ms);
}

let cartaNaTela = '', saida = null; // saida: por que a carta mudou
function trocarCarta(mesa) {
  const chave = JSON.stringify(e.carta);
  if (e.carta && chave !== cartaNaTela) {
    if (cartaNaTela && saida) despedir(mesa.querySelector('.carta'), saida);
    pintarCarta(mesa, e.carta);
  }
  cartaNaTela = chave;
}
addEventListener('resize', () => { if (cartaNaTela) ajustar($(document.body.dataset.tela === 'dica' ? 'mesa-dica' : 'mesa')); });
function pintar() {
  pintarRelogio();
  if (e.fase !== 'resumo') fecharCortina();
  if (FORA.includes(e.fase)) {
    for (const d of todos('dialog[open]')) d.close();
    $('codigo-texto').textContent = {
      inexistente: `Não achei a sala ${codigo}. Confira o código no aparelho de quem abriu a sala.`,
      encerrada: 'A sala foi fechada no aparelho principal.', cheia: 'A sala está cheia.', repetida: 'Esta sala foi aberta em outra aba deste aparelho. Continue por lá.' }[e.fase];
    return mostrar('codigo');
  }
  const { times, pontos, fase, time, juizes, pessoas } = e;
  if (eu.time === null || eu.time === 'sorteio') {
    pintarPapel();
    for (const b of todos('[data-time]')) {
      const i = Number(b.dataset.time), n = pessoas.filter((p) => p.time === i).length + !!chefeDe(i), juiz = juizes[i] ?? chefeDe(i);
      b.children[0].textContent = times[i];
      b.children[1].textContent = [n && `${n} na sala`, juiz && `fiscaliza: ${juiz.nome}`].filter(Boolean).join(', ');
    }
    return mostrar('papel');
  }
  const jogador = eu.time !== 'ver', adversario = eu.juiz && time === 1 - eu.time;
  for (const b of todos('[data-desfazer]')) b.disabled = !(adversario && e.desfazer);
  if (fase === 'jogo' && adversario) {
    $('mesa').hidden = !e.carta;
    if (e.pedido) for (const d of todos('dialog[open]')) d.close(); // a resposta do pulo não pode esperar atrás de uma janela
    mostrar('botao', String(eu.time));
    trocarCarta($('mesa'));
    if ($('pedido').hidden === !!e.pedido) {
      $('pedido').hidden = !e.pedido;
      $('controles').hidden = !!e.pedido;
      troca = performance.now();
      if (e.pedido) vibrar([60, 40, 60]);
    }
    return;
  }
  if (fase === 'jogo' && souDicador() && e.carta) {
    mostrar('dica', String(eu.time));
    trocarCarta($('mesa-dica'));
    const pular = document.querySelector('[data-dica=pular]');
    pular.hidden = !e.podePular;
    pular.setAttribute('aria-disabled', !!e.pedido);
    pular.lastElementChild.textContent = e.pedido ? 'Pedindo' : 'Pular';
    document.querySelector('[data-dica=desfazer]').disabled = !e.volta;
    return;
  }
  cartaNaTela = '';

  const [a, b] = pontos, frente = a === b ? null : a > b ? 0 : 1, valendo = ['passar', 'jogo', 'pausa'].includes(fase);
  const sou = souDicador(), adivinha = jogador && time === eu.time && !sou, quem = quemDica(), rival = 1 - time, fiscal = fiscalDe(rival), rodada = e.rodada ?? '';
  $('ranking-sobre').textContent = valendo ? `Rodada ${rodada}${adivinha && fase === 'jogo' ? `, ${times[time]}` : ''}` : { resumo: `Fim da rodada ${rodada}`, fim: 'Fim da partida' }[fase] ?? `Sala ${codigo}`;
  titulo($('ranking-titulo'), adivinha && fase === 'jogo' ? 'Adivinhe!' : valendo ? times[time] : fase === 'espera' ? 'Aguardando começar' : fase === 'resumo' && e.historico ? fimDaVez(e.historico, times) : fase === 'fim' ? (frente === null ? 'Deu empate' : `Vitória: ${times[frente]}`)
    : frente === null ? (a ? 'Tudo empatado' : 'Zero a zero') : `${times[frente]} na frente`);
  const faz = { passar: ['Você vai dar as dicas', 'vai dar as dicas'], jogo: ['Você está dando as dicas agora', 'está dando as dicas agora'] }[fase];
  $('ranking-quem').textContent = fase === 'pausa' ? 'Rodada pausada' : fase === 'resumo' && e.historico ? pontosDaRodada(e.historico, times) : fase === 'espera' ? 'A partida começa no aparelho de quem abriu a sala.' : !faz ? '' : sou ? faz[0] : `${quem ? `${quem.nome} ` : ''}${faz[1]}`;
  pintarTimes($('ranking-placar'), { times, pontos, jogando: valendo ? time : undefined }, (i) => abrirTime(e, i));
  $('ranking').dataset.fase = fase;
  $('ranking-placar').classList.toggle('vez', fase !== 'resumo'); // na revisão, o espaço é das palavras
  const doca = oQueVem();
  if (doca) pintarDoca($('doca'), doca); else $('doca').hidden = true;
  $('ranking-papeis').hidden = fase !== 'passar';
  if (fase === 'passar') pintarPapeis($('ranking-papeis'), { nome: quem?.nome, time: times[time], trocar: time === eu.time && trocarDicas }, { nome: fiscal?.nome, time: times[rival], trocar: rival === eu.time && trocarFiscal });
  const meu = jogador ? fiscalDe(eu.time) : null;
  $('ranking-fiscal').textContent = fase === 'jogo' ? (fiscal ? `${fiscal.nome} (${times[rival]}) está de olho` : '') : fase === 'passar' ? (adivinha ? 'Prepare-se: você vai adivinhar.' : '') : !meu || fase === 'resumo' ? ''
    : eu.juiz ? 'Você fiscaliza quando o outro time joga.' : `Quem fiscaliza pelo seu time: ${meu.nome}`;
  $('ranking-time').textContent = jogador && fase !== 'resumo' ? `${eu.nome}, seu time: ${times[eu.time]}` : '';
  pintarHistorico(jogador);
  $('trocar').hidden = jogador && e.formacao === 'sorteio';
  $('trocar').textContent = !jogador ? 'Entrar em um time' : e.formacao === 'nomes' ? 'Trocar de nome' : 'Trocar de time';
  mostrar('ranking');
}

// O que aparece no pé da tela entre uma rodada e outra: o botão de quem pode seguir; para os outros, por quem se espera.
function oQueVem() {
  const { fase, time, times, segue } = e, dono = e.principal?.nome ?? 'o aparelho principal';
  if (fase === 'pausa') return souDicador() ? { time, botao: 'Continuar' } : null;
  if (fase === 'passar') return souDicador() ? { time, botao: 'Começar a rodada' } : { time, espera: `Esperando ${quemDica()?.nome ?? 'quem vai dar as dicas'} começar` };
  if (fase !== 'resumo' || !segue) return null;
  const pedido = e.trocas.length && `Esperando ${dono} responder ao pedido de troca`;
  if (segue.fim) return { sobre: 'Última rodada', nome: 'A partida acabou', espera: pedido || `Esperando ${dono} mostrar o resultado` };
  const vez = 1 - time, quem = segue.n === null ? chefeDe(vez) : pessoaDe(segue.n), sou = segue.n !== null && segue.n === e.eu;
  return { time: vez, sobre: 'Agora é a vez do', nome: times[vez], quem: sou ? 'Você dá as dicas' : quem ? `${quem.nome} dá as dicas` : '',
    botao: sou && !pedido ? 'Revisamos, passar a vez' : '', espera: pedido || (sou ? '' : `Esperando ${segue.n !== null && quem ? `${quem.nome} ou ` : ''}${dono} passar a vez`) };
}

// ---------- Entrada conforme a formação dos times ----------
let papelNaTela = '', foraDaLista = false;
function pintarPapel() {
  const forma = e.formacao ?? 'livre', porNome = forma === 'nomes' && !foraDaLista, lista = e.lista ?? [];
  const chave = JSON.stringify([forma, porNome, lista, e.pessoas, e.principal, eu.time]);
  if (chave === papelNaTela) return; // não redesenha embaixo do dedo
  papelNaTela = chave;
  $('nome').hidden = document.querySelector('[for=nome]').hidden = porNome;
  $('nomes').hidden = $('fora-lista').hidden = !porNome;
  for (const b of todos('[data-time]')) b.hidden = forma !== 'livre';
  $('sortear').hidden = forma === 'livre' || porNome;
  $('sortear').disabled = eu.time === 'sorteio';
  $('sortear').textContent = eu.time === 'sorteio' ? 'Sorteando…' : 'Sortear meu time';
  $('papel-dica').textContent = porNome ? 'Toque no seu nome. O time já foi sorteado.' : forma === 'livre' ? 'Escreva seu nome e toque no seu time.' : 'Escreva seu nome para sortear o time.';
  const dentro = new Set([...e.pessoas, e.principal].map((p) => p?.nome));
  $('nomes').replaceChildren(...(porNome ? lista : []).map(({ nome, time }) => {
    const b = el('button', { type: 'button', className: `papel ${time ? 'amarelo' : 'azul'}`, disabled: dentro.has(nome), onclick: () => { eu.nome = $('nome').value = nome; escolher(time); } }, nome);
    if (dentro.has(nome)) b.append(el('small', { textContent: 'já entrou' }));
    return b;
  }));
}

// ---------- Palavras da rodada ----------
let historicoNaTela = '', abertas = new Set(), rodadaAberta;
function pintarHistorico(jogador) {
  const h = jogador ? e.historico : null, lider = eu.juiz && e.fase === 'resumo';
  $('historico').hidden = !h;
  if (!h) { historicoNaTela = ''; return; }
  if (rodadaAberta !== e.numero) { rodadaAberta = e.numero; abertas = new Set(h.cartas.flatMap((c, i) => (c.res === 'naopode' ? [i] : []))); }
  const chave = JSON.stringify([h, e.trocas, lider, e.podePular, e.times, e.numero]);
  if (chave === historicoNaTela) return; // não redesenha embaixo do dedo
  historicoNaTela = chave;
  $('historico-titulo').textContent = `Palavras da rodada: ${e.times[h.time]}`;
  $('historico-dica').textContent = `Toque na palavra para ver as proibidas.${lider ? ' Resultado errado? Toque na palavra e peça a troca.' : ''}`;
  $('historico-lista').replaceChildren(...h.cartas.map((c, i) => {
    const res = el('span', { className: 'res' }), pedida = e.trocas.find((t) => t.carta === i && t.time === eu.time);
    pintarResultado(res, c.res, e.podePular);
    const mais = !lider || pedida ? [] : [el('p', { textContent: 'Pedir para trocar por:' }), el('div', { className: 'par' },
      ...Object.keys(RES).filter((r) => r !== c.res).map((r) => el('button', { className: 'placa clara', textContent: nomeRes(r, e.podePular),
        onclick: () => comando('trocar', { carta: i, res: r }) })))];
    return linhaCarta(c, res, { aberta: abertas.has(i), mudou: (sim) => (sim ? abertas.add(i) : abertas.delete(i)),
      nota: pedida && `Troca pedida: ${nomeRes(pedida.res, e.podePular)}`, mais });
  }));
}

// ---------- Quem dá as dicas ----------
// Sem ninguém marcado, é quem joga com o aparelho principal; se ele não for do time, o jogo não sabe o nome.
const quemDica = () => (e.dicador === undefined ? chefeDe(e.time) : pessoaDe(e.dicador));
const colegas = (atual) => e.pessoas.filter((p) => p.time === eu.time && p.n !== atual).map((p) => (p.n === e.eu ? { ...p, nome: `${p.nome} (você)` } : p));
function trocarDicas() {
  const gente = colegas(e.dicador), chefe = chefeDe(eu.time);
  if (e.dicador !== undefined) gente.push({ n: null, nome: chefe ? `${chefe.nome} (aparelho principal)` : 'Quem estiver com o aparelho principal' });
  escolherPessoa({ titulo: 'Trocar quem dá as dicas', nomeTime: e.times[eu.time], time: eu.time, gente }, (p) => comando('dicador', { para: p.n }));
}
function trocarFiscal() {
  const f = fiscalDe(eu.time), gente = colegas(f?.n), chefe = chefeDe(eu.time);
  if (chefe && f?.n) gente.push({ n: null, nome: `${chefe.nome} (aparelho principal)` });
  escolherPessoa({ titulo: 'Trocar quem fiscaliza', nomeTime: e.times[eu.time], time: eu.time, gente }, async (p) => {
    if (!await pedir('juiz', { para: p.n })) avisar(`Não deu para passar para ${p.nome}. Tente de novo.`, 3000);
  });
}
for (const b of todos('[data-alterar]')) b.onclick = trocarFiscal;
const pessoaDe = (n) => e.pessoas.find((p) => p.n === n);
$('pronto').onclick = () => { if (performance.now() - faseNova >= 500) comando({ pausa: 'continuar', passar: 'comecar', resumo: 'seguir' }[e.fase]); };
for (const b of todos('[data-dica]')) {
  b.onclick = () => {
    if (b.getAttribute('aria-disabled') === 'true' || (b.dataset.dica !== 'pausar' && performance.now() - cartaNova < 350)) return;
    comando(b.dataset.dica);
  };
}

// ---------- Cronômetro ----------
let segundo = 0;
function pintarRelogio() {
  const correndo = e?.fase === 'jogo' && eu.time !== null;
  const falta = correndo ? Math.max(0, e.restante - (performance.now() - chegou)) : 0, s = Math.ceil(falta / 1000);
  for (const r of todos('[data-relogio]')) {
    r.hidden = !correndo;
    r.classList.toggle('acabando', s <= FINAL);
    if (r.lastElementChild.textContent !== String(s)) r.lastElementChild.textContent = s;
    r.querySelector('.anel').style.strokeDashoffset = 1 - falta / (e?.duracao || 1);
  }
  if (correndo && s !== segundo && s <= FINAL && s > 0 && rodadaMinha()) tocar.tique();
  segundo = s;
  reta(correndo ? s : null, vibrar);
  if (!e?.times) return;
  const nome = e.times[e.time], quem = quemDica();
  const texto = e.pedido ? `${nome} quer pular` : s <= FINAL ? 'Últimos segundos!' : `${quem?.nome ?? nome} está dando as dicas`;
  if ($('botao-titulo').textContent !== texto) $('botao-titulo').textContent = texto;
  $('botao-time').textContent = quem ? nome : '';
}
setInterval(() => { if (e?.fase === 'jogo') pintarRelogio(); }, 100);

async function comando(tipo, mais) {
  const ok = await pedir('comando', { tipo, numero: e.numero, ...mais });
  if (!ok) avisar('Não chegou ao aparelho principal. Tente de novo.', 3000);
  return ok;
}
$('naopode').onclick = async () => {
  if (performance.now() < bloqueio || !conectado) return;
  bloquear(1200);
  clearTimeout(espera);
  espera = setTimeout(() => avisar('Não contou: a carta já tinha mudado.', 2500), 1500);
  if (!await comando('naopode')) clearTimeout(espera);
};
// Os botões do pedido e os de sempre ocupam o mesmo lugar: um toque logo após a troca era para o botão anterior.
const trocou = () => performance.now() - troca < 500;
for (const b of todos('[data-pedido]')) b.onclick = () => { if (!trocou()) comando(b.dataset.pedido); };
for (const b of todos('[data-desfazer]')) {
  b.onclick = async () => { if (trocou()) return; b.disabled = true; if (await comando('desfazer')) avisar('“Não pode” desfeito', 1800); else b.disabled = false; };
}

// ---------- Entrada ----------
function escolher(time) {
  eu.time = time;
  eu.juiz = false;
  memoria.gravar();
  entrar(); pintar(); manterAcesa();
}
for (const b of todos('[data-time]')) {
  b.onclick = () => { if (lerNome()) escolher(Number(b.dataset.time)); };
}
function lerNome() {
  eu.nome = $('nome').value.trim();
  if (!eu.nome) { $('papel-dica').textContent = 'Falta o seu nome.'; $('nome').focus(); }
  return eu.nome;
}
$('sortear').onclick = () => { if (lerNome()) escolher('sorteio'); };
$('fora-lista').onclick = () => { foraDaLista = true; pintar(); $('nome').focus(); };
$('so-ver').onclick = () => escolher('ver');
$('trocar').onclick = () => { foraDaLista = false; eu.time = null; eu.juiz = false; memoria.gravar(); pedir('entrar', { time: null }); pintar(); };
// Sair libera o time e o posto de juiz; sem internet, sai do mesmo jeito.
async function sair() {
  const estava = typeof eu.time === 'number';
  eu.time = null; eu.juiz = false; memoria.gravar();
  if (estava) await Promise.race([pedir('entrar', { time: null }), new Promise((r) => setTimeout(r, 1500))]);
  fonte?.close();
  location.replace('./');
}
for (const b of todos('[data-sair]')) b.onclick = sair;
$('sair').onclose = () => { if ($('sair').returnValue === 'sim') sair(); $('sair').returnValue = ''; };
// Botão voltar do celular: fecha a janela aberta ou pergunta, em vez de sair da sala sem querer.
const naSala = () => e && !FORA.includes(e.fase);
const guardarVolta = () => { if (naSala() && !history.state?.np) history.pushState({ np: true }, ''); };
addEventListener('click', guardarVolta, { capture: true }); // o navegador ignora o que for guardado sem um toque
addEventListener('popstate', () => {
  if (history.state?.np || !naSala()) return;
  guardarVolta();
  const janela = [...todos('dialog[open]')].at(-1);
  if (janela) return janela.close();
  $('sair-texto').textContent = `Para voltar depois, entre de novo com o código ${codigo}.`;
  abrirJanela($('sair'));
});
addEventListener('pageshow', (ev) => { if (ev.persisted) location.reload(); }); // voltou depois de sair: conecta de novo
$('nome').onkeydown = (ev) => { if (ev.key === 'Enter') ev.target.blur(); }; // fecha o teclado e mostra os times

async function manterAcesa() {
  try { await navigator.wakeLock?.request('screen'); } catch { /* o navegador recusou: a tela apaga no tempo normal */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && codigo && eu.time !== null) manterAcesa(); });

$('nome').value = eu.nome;

som.ligado = $('som').checked = eu.som;
$('som').onchange = () => { eu.som = som.ligado = $('som').checked; memoria.gravar(); if (eu.som) tocar.acertou(); };
addEventListener('click', ligarAudio, { capture: true }); // a cada toque: o celular corta o som quando a tela apaga

// ---------- Câmera ----------
let desligar, leitura = 0; // leitura: cada abertura da janela tem a sua; a que ficou para trás desliga a própria câmera
$('ler-qr').hidden = !temCamera();
$('ler-qr').onclick = async () => {
  const vez = ++leitura, vale = () => vez === leitura;
  $('camera-texto').textContent = 'Abrindo a câmera…';
  abrirJanela($('camera'));
  try {
    const parar = await ler($('camera-video'), (texto) => {
      const sala = codigoDe(texto);
      if (sala) location.href = `entrar.html?sala=${sala}`; else $('camera-texto').textContent = 'Este QR Code não é de uma sala do Não Pode.';
      return !!sala;
    }, vale);
    if (!vale()) return parar(); // fecharam antes de a câmera abrir
    desligar = parar;
    if ($('camera-texto').textContent === 'Abrindo a câmera…') $('camera-texto').textContent = 'É o QR Code que aparece no aparelho de quem abriu a sala.';
  } catch {
    if (!vale()) return;
    $('camera').close();
    $('codigo-texto').textContent = 'Não consegui abrir a câmera. Digite o código da sala.';
    $('campo').focus();
  }
};
$('camera').onclose = () => { leitura++; desligar?.(); desligar = null; };

// ---------- Espera ----------
acordar();
const pedida = Date.now();
function esperar() {
  if (e) return;
  const demais = Date.now() - pedida > 90_000;
  const [cima, texto] = demais ? ['Sem resposta da sala', 'Confira a internet. Continuo tentando.'] : pintarEspera($('espera-relogio'), pedida, 'Entrando na sala…');
  if (demais) $('espera-relogio').hidden = true;
  if ($('espera-titulo').textContent !== cima) titulo($('espera-titulo'), cima);
  $('espera-texto').textContent = texto;
  mostrar('espera');
  setTimeout(esperar, 250);
}
if (codigo.length === 4) { $('campo').value = codigo; esperar(); conectar(); } else mostrar('codigo');
// Versão nova do jogo: os arquivos guardados mudaram, e recarregar evita misturar os dois. No meio da rodada, fica para depois.
if (navigator.serviceWorker?.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (!['jogo', 'pausa'].includes(e?.fase)) location.reload(); });
