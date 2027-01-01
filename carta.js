// Desenho da carta, igual no aparelho principal e no celular do juiz.
let desenhadas = 0;
export function pintarCarta(raiz, { resposta, proibidas }) {
  const h = raiz.querySelector('h2');
  h.textContent = resposta;
  h.style.setProperty('--letras', Math.max(...resposta.split(/[\s-]+/).map((p) => p.length), 6));
  raiz.querySelector('ul').replaceChildren(...proibidas.map((p) => {
    const li = Object.assign(document.createElement('li'), { textContent: p });
    li.style.setProperty('--letras', Math.max(p.length, 8));
    return li;
  }));
  // O leitor de tela avisa que a carta mudou, mas não lê a resposta em voz alta: quem adivinha está ao lado.
  raiz.querySelector('[role=status]').textContent = `Carta nova, número ${++desenhadas}`;
  ajustar(raiz);
}
// Respostas longas quebram em várias linhas: encolhe até caber na faixa.
export function ajustar(raiz) {
  const h = raiz.querySelector('h2');
  for (let a = 1; a > .4; a -= .06) {
    h.style.setProperty('--ajuste', a);
    if (h.scrollHeight <= h.clientHeight + 1 && h.scrollWidth <= h.clientWidth) return;
  }
}

const calmo = matchMedia('(prefers-reduced-motion: reduce)');
/** A carta antiga sai por cima da nova, sem travar os botões. Chame antes de pintar a nova. */
export function despedir(carta, res) {
  if (carta.hidden) return;
  const velha = carta.cloneNode(true), mesa = carta.parentElement;
  velha.classList.add('saindo');
  velha.ariaHidden = 'true';
  velha.removeAttribute('id');
  velha.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
  mesa.querySelectorAll('.saindo').forEach((e) => e.remove());
  mesa.append(velha);
  const emblema = res === 'naopode' && document.querySelector('.emblema'); // o carimbo só existe no aparelho principal
  if (emblema) {
    const c = emblema.cloneNode(true);
    c.setAttribute('class', 'carimbo');
    velha.append(c);
    if (!calmo.matches) c.animate([{ transform: 'scale(1.9) rotate(-12deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 170, easing: 'cubic-bezier(.3,0,.2,1)' });
  }
  const fim = { acertou: 'translateY(-115%) rotate(3deg)', pulou: 'translateX(-115%) rotate(-4deg)', naopode: 'translateY(120%) rotate(-5deg)' }[res];
  const quadros = calmo.matches ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: 'none' }, { transform: fim }];
  velha.animate(quadros, { duration: 280, delay: emblema ? 620 : 0, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' })
    .finished.then(() => velha.remove(), () => {});
}

/** Avisa que o turno acabou: cobre a tela na cor do time e sai sozinha. Segura os toques de quem ainda marcava cartas. */
export function cortina(tempo, nome, time) {
  fecharCortina();
  const c = el('div', { className: `cortina ${time ? 'amarelo' : 'azul'}`, ariaHidden: 'true' }, el('b', { textContent: tempo ? 'Tempo!' : 'Fim!' }), el('p', { textContent: `Acabou a vez do ${nome}` }));
  document.body.append(c);
  c.animate([{ transform: 'none' }, { transform: 'translateY(-100%)' }], { duration: calmo.matches ? 1 : 450, delay: 2000, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' }).finished.then(() => c.remove(), () => {});
}
export const fecharCortina = () => document.querySelector('.cortina')?.remove();

export const icone = (id) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('aria-hidden', 'true');
  s.append(document.createElementNS(s.namespaceURI, 'use'));
  s.firstChild.setAttribute('href', `#${id}`);
  return s;
};
export const el = (tag, props = {}, ...filhos) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...filhos);
  return e;
};

// ---------- Histórico da rodada, no aparelho principal e nos convidados ----------
export const RES = { acertou: ['Acertou', 'i-certo'], naopode: ['Não pode', 'i-proibido'], pulou: ['Pulou', 'i-pular'] };
export const nomeRes = (res, podePular) => (res === 'pulou' && !podePular ? 'Sem ponto' : RES[res][0]);
export function pintarResultado(alvo, res, podePular) {
  alvo.dataset.res = res;
  alvo.replaceChildren(icone(RES[res][1]), nomeRes(res, podePular));
}
/** Tocar na palavra mostra as proibidas; `mais` entra embaixo delas. */
export function linhaCarta({ resposta, proibidas }, resultado, { aberta = false, mudou, nota, mais = [] } = {}) {
  const detalhe = el('div', { className: 'detalhe', hidden: !aberta }, el('p', { textContent: `Não podia dizer: ${proibidas.join(', ')}.` }), ...mais);
  const b = el('button', { type: 'button', className: 'palavra', ariaExpanded: String(aberta) }, resposta);
  if (nota) b.append(el('small', { textContent: nota }));
  b.onclick = () => { detalhe.hidden = !detalhe.hidden; b.ariaExpanded = String(!detalhe.hidden); mudou?.(!detalhe.hidden); };
  return el('li', {}, el('div', { className: 'linha' }, b, resultado), detalhe);
}

/** Título com nome de time: a palavra mais longa define o tamanho da letra, para não quebrar no meio. */
export function titulo(alvo, texto) {
  alvo.textContent = texto;
  alvo.style.setProperty('--letras', Math.max(...texto.split(/\s+/).map((p) => p.length)));
}
