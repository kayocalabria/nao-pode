// Celular do convidado: botão "Não pode!" para o líder adversário e placar para todos os outros.
const $ = (id) => document.getElementById(id);
const codigo = (new URLSearchParams(location.search).get('sala') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
const CHAVE = `np-papel-${codigo}`;
const memoria = {
  ler() { try { return sessionStorage.getItem(CHAVE); } catch { return null; } },
  gravar(v) { try { v === null ? sessionStorage.removeItem(CHAVE) : sessionStorage.setItem(CHAVE, v); } catch { /* aba privada */ } },
};
let papel = memoria.ler(); // '0' | '1' (líder do time) | 'ver' | null
let e = null, chegou = 0, fonte, bloqueio = 0, espera, conectado = false;

function conectar() {
  fonte?.close();
  const f = fonte = new EventSource(`sala/${codigo}/eventos?papel=${papel ?? ''}`);
  f.onopen = () => { conectado = true; avisar(''); };
  f.onmessage = (ev) => {
    const novo = JSON.parse(ev.data);
    // Se o meu time acabou de ganhar um ponto, trava o botão um instante: o toque seguinte cairia na carta nova.
    if (e?.fase === 'jogo' && novo.fase === 'jogo' && novo.time === 1 - papel && novo.pontos[papel] > e.pontos[papel]) {
      clearTimeout(espera);
      bloquear(1200);
      avisar(`Ponto para ${novo.times[papel]}`, 1800);
      navigator.vibrate?.(60);
    }
    e = novo; chegou = performance.now();
    pintar();
  };
  f.onerror = () => {
    conectado = false;
    if (e && !['inexistente', 'encerrada', 'cheia'].includes(e.fase)) avisar('Sem conexão. Tentando de novo…');
    if (f.readyState === EventSource.CLOSED && f === fonte) setTimeout(() => f === fonte && conectar(), 3000);
  };
}

function mostrar(tela, cor = '') {
  if (document.body.dataset.tela === tela && !$(tela).hidden) { document.body.dataset.cor = cor; return; }
  for (const s of document.querySelectorAll('.tela')) s.hidden = s.id !== tela;
  document.body.dataset.tela = tela;
  document.body.dataset.cor = cor;
  scrollTo(0, 0);
  document.querySelector('meta[name=theme-color]').content = { 0: '#0b4fb3', 1: '#ffc20e' }[cor] ?? '#2b2e33';
  $(tela).querySelector('h1').focus({ preventScroll: true });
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

function pintar() {
  if (['inexistente', 'encerrada', 'cheia'].includes(e.fase)) {
    $('codigo-texto').textContent = {
      inexistente: `Não achei a sala ${codigo}. Confira o código no aparelho principal.`,
      encerrada: 'A sala foi fechada no aparelho principal.', cheia: 'A sala está cheia.' }[e.fase];
    return mostrar('codigo');
  }
  const { times, pontos, fase, time } = e;
  if (papel === null) {
    for (const b of document.querySelectorAll('.papel')) {
      b.children[0].textContent = `Líder: ${times[b.dataset.papel]}`;
      b.children[1].textContent = e.lideres[b.dataset.papel] ? 'Já tem um líder na sala' : '';
    }
    return mostrar('papel');
  }
  const lider = papel !== 'ver', adversario = lider && time === 1 - papel;
  for (const b of document.querySelectorAll('[data-desfazer]')) {
    b.disabled = !(adversario && e.desfazer);
    if (b.closest('#ranking')) b.hidden = b.disabled || fase !== 'resumo';
  }
  if (fase === 'jogo' && adversario) return mostrar('botao', papel);

  const [a, b] = pontos, frente = a === b ? null : a > b ? 0 : 1;
  $('ranking-titulo').textContent = fase === 'fim' ? (frente === null ? 'Deu empate' : `Vitória: ${times[frente]}`)
    : frente === null ? (a ? 'Tudo empatado' : 'Zero a zero') : `${times[frente]} na frente`;
  [...$('ranking-lista').children].sort((x, y) => x.classList.contains('amarelo') - y.classList.contains('amarelo')).forEach((li, i) => {
    li.children[0].textContent = pontos[i] >= pontos[1 - i] ? '1º' : '2º';
    li.children[1].textContent = times[i];
    li.children[2].textContent = pontos[i];
  });
  const primeiro = $('ranking-lista').querySelector(frente === 1 ? '.amarelo' : '.azul');
  if ($('ranking-lista').firstElementChild !== primeiro) $('ranking-lista').prepend(primeiro);
  pintarTexto();
  $('trocar').textContent = lider ? `Você é líder: ${times[papel]}. Trocar` : 'Você só vê o placar. Trocar';
  mostrar('ranking');
}
function pintarTexto() {
  if (!e?.times) return;
  const nome = e.times[e.time];
  const s = Math.max(0, Math.ceil((e.restante - (performance.now() - chegou)) / 1000));
  const texto = { espera: 'A partida ainda não começou.', passar: `Próximo a jogar: ${nome}`, jogo: `${nome} está jogando: ${s} s`,
    pausa: 'Rodada pausada', resumo: `Fim da rodada: ${nome}`, fim: 'Fim da partida' }[e.fase] ?? '';
  if ($('ranking-texto').textContent !== texto) $('ranking-texto').textContent = texto;
}
setInterval(() => { if (e?.fase === 'jogo') pintarTexto(); }, 250);

async function comando(tipo) {
  const numero = e.numero;
  try {
    const r = await fetch(`sala/${codigo}/comando`, { method: 'POST', body: JSON.stringify({ tipo, time: Number(papel), numero }) });
    if (!r.ok) throw new Error(r.status);
    return true;
  } catch {
    avisar('Não chegou ao aparelho principal. Tente de novo.', 3000);
    return false;
  }
}
$('naopode').onclick = async () => {
  if (performance.now() < bloqueio || !conectado) return;
  bloquear(1200);
  clearTimeout(espera);
  espera = setTimeout(() => avisar('Não contou: a carta já tinha mudado.', 2500), 1500);
  if (!await comando('naopode')) clearTimeout(espera);
};
for (const b of document.querySelectorAll('[data-desfazer]')) {
  b.onclick = async () => { b.disabled = true; if (await comando('desfazer')) avisar('“Não pode” desfeito', 1800); else b.disabled = false; };
}
for (const b of document.querySelectorAll('[data-papel]')) {
  b.onclick = () => { papel = b.dataset.papel; memoria.gravar(papel); conectar(); pintar(); manterAcesa(); };
}
$('trocar').onclick = () => { papel = null; memoria.gravar(null); conectar(); pintar(); };

async function manterAcesa() {
  try { await navigator.wakeLock?.request('screen'); } catch { /* o navegador recusou: a tela apaga no tempo normal */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && codigo && papel !== null) manterAcesa(); });

if (codigo.length === 4) { $('campo').value = codigo; avisar('Entrando na sala…'); conectar(); } else mostrar('codigo');
