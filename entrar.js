// Celular do convidado: placar e cronômetro para todos; carta e controles para quem dá as dicas; espelho da carta e botão "Não pode!" para o juiz do time adversário.
import { reta, FINAL } from './alerta.js';
import { pintarCarta, ajustar, el, RES, nomeRes, pintarResultado, linhaCarta, titulo } from './carta.js';
import { abrirJanela, abrirTime } from './janelas.js';
import { SERVIDOR } from './endereco.js';

const $ = (id) => document.getElementById(id);
const todos = (s) => document.querySelectorAll(s);
const FORA = ['inexistente', 'encerrada', 'cheia'];
const codigo = (new URLSearchParams(location.search).get('sala') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
const memoria = {
  ler() { try { return JSON.parse(localStorage.getItem('np-eu')) ?? {}; } catch { return {}; } },
  gravar() { try { localStorage.setItem('np-eu', JSON.stringify({ codigo, ...eu })); } catch { /* aba privada: vale só até fechar */ } },
};
const salvo = memoria.ler();
// time: 0 ou 1, 'ver' (só placar), 'sorteio' (esperando o servidor sortear) ou null (ainda não escolheu)
const eu = {
  id: salvo.codigo === codigo ? salvo.id : Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''),
  nome: salvo.nome ?? '', time: salvo.codigo === codigo ? salvo.time : null, juiz: salvo.codigo === codigo && salvo.juiz === true,
};
let e = null, chegou = 0, fonte, bloqueio = 0, troca = 0, espera, conectado = false, entrando = false;
const vibrar = (p) => navigator.vibrate?.(p);

function conectar() {
  fonte?.close();
  const f = fonte = new EventSource(`${SERVIDOR}sala/${codigo}/eventos?id=${eu.id}`);
  f.onopen = () => { conectado = true; avisar(''); };
  f.onmessage = (ev) => {
    const novo = JSON.parse(ev.data), antes = e;
    e = novo; chegou = performance.now();
    if (e.fase === 'encerrada') f.close(); // sem isto, a reconexão trocaria o aviso por "não achei a sala"
    if (FORA.includes(e.fase)) return pintar();
    if (e.eu === null && (typeof eu.time === 'number' || eu.time === 'sorteio')) entrar(); // o servidor reiniciou ou a tela apagou: volta para o time
    if (e.eu !== null) { conferirTime(); conferirJuiz(); }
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
        else if (antes.pedido && !e.pedido) avisar('O juiz não liberou o pulo.', 2500);
        if (e.pontos[1 - e.time] > antes.pontos[1 - e.time]) { cartaNova = performance.now() + 700; avisar(`Não pode! Ponto para ${e.times[1 - e.time]}`, 1800); vibrar([90, 40, 160]); }
      }
    }
    pintar();
  };
  f.onerror = () => {
    conectado = false;
    if (e && !FORA.includes(e.fase)) avisar('Sem conexão. Tentando de novo…');
    if (f.readyState === EventSource.CLOSED && f === fonte) setTimeout(() => f === fonte && conectar(), 3000);
  };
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
const chefeDe = (time) => (e.principal?.time === time ? e.principal : null); // quem joga com o aparelho principal
const souDicador = () => typeof eu.time === 'number' && e.eu !== null && e.dicador === e.eu && e.time === eu.time;
let cartaNova = 0; // um toque logo após a troca de carta era para a anterior
function conferirJuiz() {
  const sou = e.juizes[eu.time]?.n === e.eu;
  if (sou === eu.juiz) return;
  eu.juiz = sou;
  memoria.gravar();
  if (sou) { avisar(`Você é o juiz: ${e.times[eu.time]}`, 3000); vibrar([80, 60, 80]); }
  else avisar(`${(e.juizes[eu.time] ?? chefeDe(eu.time))?.nome ?? 'Outra pessoa'} agora é o juiz`, 3000);
}

function mostrar(tela, cor = '') {
  document.body.dataset.cor = cor;
  document.querySelector('meta[name=theme-color]').content = { 0: '#0b4fb3', 1: '#ffc20e' }[cor] ?? '#2b2e33';
  if (document.body.dataset.tela === tela && !$(tela).hidden) return;
  for (const s of todos('.tela')) s.hidden = s.id !== tela;
  document.body.dataset.tela = tela;
  if (tela === 'dica' || tela === 'botao') for (const d of todos('dialog[open]')) d.close(); // a carta não pode ficar atrás de uma janela
  scrollTo(0, 0);
  if (!$('juizes').open) $(tela).querySelector('h1').focus({ preventScroll: true });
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

let cartaNaTela = '';
addEventListener('resize', () => { if (cartaNaTela) ajustar($(document.body.dataset.tela === 'dica' ? 'mesa-dica' : 'mesa')); });
function pintar() {
  pintarRelogio();
  if (FORA.includes(e.fase)) {
    for (const d of todos('dialog[open]')) d.close();
    $('codigo-texto').textContent = {
      inexistente: `Não achei a sala ${codigo}. Confira o código no aparelho principal.`,
      encerrada: 'A sala foi fechada no aparelho principal.', cheia: 'A sala está cheia.' }[e.fase];
    return mostrar('codigo');
  }
  const { times, pontos, fase, time, juizes, pessoas } = e;
  if (eu.time === null || eu.time === 'sorteio') {
    pintarPapel();
    for (const b of todos('[data-time]')) {
      const i = Number(b.dataset.time), n = pessoas.filter((p) => p.time === i).length + !!chefeDe(i), juiz = juizes[i] ?? chefeDe(i);
      b.children[0].textContent = times[i];
      b.children[1].textContent = [n && `${n} na sala`, juiz && `juiz: ${juiz.nome}`].filter(Boolean).join(', ');
    }
    return mostrar('papel');
  }
  const jogador = eu.time !== 'ver', adversario = eu.juiz && time === 1 - eu.time;
  for (const b of todos('[data-desfazer]')) b.disabled = !(adversario && e.desfazer);
  pintarJuizes();
  if (fase === 'jogo' && adversario) {
    $('mesa').hidden = !e.carta;
    mostrar('botao', String(eu.time));
    const chave = JSON.stringify(e.carta);
    if (e.carta && chave !== cartaNaTela) pintarCarta($('mesa'), e.carta);
    cartaNaTela = chave;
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
    const chave = JSON.stringify(e.carta);
    if (chave !== cartaNaTela) pintarCarta($('mesa-dica'), e.carta);
    cartaNaTela = chave;
    const pular = document.querySelector('[data-dica=pular]');
    pular.hidden = !e.podePular;
    pular.setAttribute('aria-disabled', !!e.pedido);
    pular.lastElementChild.textContent = e.pedido ? 'Pedindo' : 'Pular';
    document.querySelector('[data-dica=desfazer]').disabled = !e.volta;
    return;
  }
  cartaNaTela = '';

  const [a, b] = pontos, frente = a === b ? null : a > b ? 0 : 1;
  titulo($('ranking-titulo'), fase === 'fim' ? (frente === null ? 'Deu empate' : `Vitória: ${times[frente]}`)
    : frente === null ? (a ? 'Tudo empatado' : 'Zero a zero') : `${times[frente]} na frente`);
  for (const li of $('ranking-lista').children) {
    const b = li.firstElementChild, i = b.classList.contains('amarelo') ? 1 : 0;
    b.children[0].textContent = pontos[i] >= pontos[1 - i] ? '1º' : '2º';
    b.children[1].textContent = times[i];
    b.children[2].textContent = pontos[i];
    b.setAttribute('aria-label', `${times[i]}: ${pontos[i]}. Ver integrantes`);
  }
  const primeiro = $('ranking-lista').querySelector(frente === 1 ? '.amarelo' : '.azul').parentElement;
  if ($('ranking-lista').firstElementChild !== primeiro) $('ranking-lista').prepend(primeiro);

  const juiz = jogador ? juizes[eu.time] : null, vago = jogador && !juiz?.presente, chefe = vago && chefeDe(eu.time);
  $('ranking-time').textContent = jogador ? `${eu.nome}, seu time: ${times[eu.time]}` : '';
  $('ranking-juiz').textContent = !jogador ? '' : eu.juiz ? `Você é o juiz: ${times[eu.time]}`
    : chefe ? `Juiz do seu time: ${chefe.nome}` : !juiz ? `Falta um juiz: ${times[eu.time]}` : vago ? `${juiz.nome} (juiz) saiu da sala` : `Juiz do seu time: ${juiz.nome}`;
  $('assumir').hidden = !vago || eu.juiz;
  pintarDicador();
  pintarHistorico(jogador);
  document.querySelector('#ranking [data-alterar]').hidden = !eu.juiz;
  $('trocar').hidden = jogador && e.formacao === 'sorteio';
  $('trocar').textContent = !jogador ? 'Entrar em um time' : e.formacao === 'nomes' ? 'Trocar de nome' : 'Trocar de time';
  mostrar('ranking');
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
  if (rodadaAberta !== e.numero) { rodadaAberta = e.numero; abertas = new Set(); }
  const chave = JSON.stringify([h, e.trocas, lider, e.podePular, e.times, e.numero]);
  if (chave === historicoNaTela) return; // não redesenha embaixo do dedo
  historicoNaTela = chave;
  $('historico-titulo').textContent = `Palavras da rodada: ${e.times[h.time]}`;
  $('historico-dica').textContent = `Toque na palavra para ver as proibidas${lider ? ' ou pedir para trocar o resultado' : ''}.`;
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
let opcoes = '';
function pintarDicador() {
  const sou = souDicador(), quem = e.dicador === undefined ? chefeDe(e.time) : pessoaDe(e.dicador), minhaVez = e.fase === 'passar' && e.time === eu.time;
  $('ranking-dica').textContent = !quem || !['passar', 'jogo', 'pausa'].includes(e.fase) ? '' : sou ? 'Você dá as dicas nesta rodada.' : `${quem.nome} dá as dicas.`;
  $('pronto').hidden = !sou || !['passar', 'pausa'].includes(e.fase);
  $('pronto').textContent = e.fase === 'pausa' ? 'Continuar' : 'Estou pronto';
  $('escolha').hidden = !minhaVez;
  if (!minhaVez) return;
  const time = e.pessoas.filter((p) => p.time === eu.time), chefe = chefeDe(eu.time), chave = JSON.stringify([time, chefe]);
  if (chave !== opcoes) { // não redesenha com a lista aberta
    opcoes = chave;
    $('dicador').replaceChildren(...time.map((p) => new Option(p.n === e.eu ? `${p.nome} (você)` : p.nome, p.n)), new Option(chefe ? `${chefe.nome} (aparelho principal)` : 'Aparelho principal', ''));
  }
  $('dicador').value = e.dicador ?? '';
}
const pessoaDe = (n) => e.pessoas.find((p) => p.n === n);
$('dicador').onchange = async (ev) => { if (!await comando('dicador', { para: ev.target.value ? Number(ev.target.value) : null })) pintarDicador(); };
$('pronto').onclick = () => comando(e.fase === 'pausa' ? 'continuar' : 'comecar');
for (const b of todos('[data-dica]')) {
  b.onclick = () => {
    if (b.getAttribute('aria-disabled') === 'true' || (b.dataset.dica !== 'pausar' && performance.now() - cartaNova < 350)) return;
    comando(b.dataset.dica);
  };
}

// ---------- Cronômetro ----------
function pintarRelogio() {
  const correndo = e?.fase === 'jogo' && eu.time !== null;
  const falta = correndo ? Math.max(0, e.restante - (performance.now() - chegou)) : 0, s = Math.ceil(falta / 1000);
  for (const r of todos('[data-relogio]')) {
    r.hidden = !correndo;
    r.classList.toggle('acabando', s <= FINAL);
    if (r.lastElementChild.textContent !== String(s)) r.lastElementChild.textContent = s;
    r.querySelector('.anel').style.strokeDashoffset = 1 - falta / (e?.duracao || 1);
  }
  reta(correndo ? s : null, vibrar);
  if (!e?.times) return;
  const nome = e.times[e.time], pede = e.pedido && eu.juiz && e.time === 1 - eu.time;
  const texto = { espera: 'Aguardando o aparelho principal.', passar: `Próximo a jogar: ${nome}`,
    jogo: pede ? `${nome} quer pular` : s <= FINAL ? 'Últimos segundos!' : `${nome} está jogando`, pausa: 'Rodada pausada', resumo: `Fim da rodada: ${nome}`, fim: 'Fim da partida' }[e.fase] ?? '';
  for (const p of todos('[data-vez]')) if (p.textContent !== texto) p.textContent = texto;
}
setInterval(() => { if (e?.fase === 'jogo') pintarRelogio(); }, 100);

// ---------- Juiz ----------
let desenhada = '';
function pintarJuizes() {
  if (!eu.juiz) { if ($('juizes').open) $('juizes').close(); return; }
  const colegas = e.pessoas.filter((p) => p.time === eu.time && p.n !== e.eu), chefe = chefeDe(eu.time);
  if (chefe) colegas.push({ n: null, nome: `${chefe.nome} (aparelho principal)` });
  const chave = JSON.stringify(colegas);
  if (chave === desenhada) return; // não redesenha embaixo do dedo
  desenhada = chave;
  $('juizes-texto').textContent = colegas.length ? 'Quem do seu time vai vigiar no seu lugar?' : 'Ninguém mais do seu time está na sala. Peça para entrarem com o código.';
  $('juizes-lista').replaceChildren(...colegas.map((p) => {
    const b = Object.assign(document.createElement('button'), { className: `papel ${eu.time ? 'amarelo' : 'azul'}`, textContent: p.nome });
    b.onclick = async () => {
      $('juizes').close();
      if (!await pedir('juiz', { para: p.n })) avisar(`Não deu para passar para ${p.nome}. Tente de novo.`, 3000);
    };
    return b;
  }));
}
for (const b of todos('[data-alterar]')) b.onclick = () => abrirJanela($('juizes'));
$('assumir').onclick = async () => { if (!await pedir('juiz')) avisar('Seu time já tem um juiz.', 3000); };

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
[...$('ranking-lista').children].forEach((li) => {
  const b = li.firstElementChild;
  b.onclick = () => abrirTime(e, b.classList.contains('amarelo') ? 1 : 0);
});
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
if (codigo.length === 4) { $('campo').value = codigo; avisar('Entrando na sala…'); conectar(); } else mostrar('codigo');
