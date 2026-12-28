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
