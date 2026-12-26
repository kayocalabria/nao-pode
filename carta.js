// Desenho da carta, igual no aparelho principal e no celular do juiz.
export function pintarCarta(raiz, { resposta, proibidas }) {
  const h = raiz.querySelector('h2');
  h.textContent = resposta;
  h.style.setProperty('--letras', Math.max(...resposta.split(/[\s-]+/).map((p) => p.length), 6));
  raiz.querySelector('ul').replaceChildren(...proibidas.map((p) => {
    const li = Object.assign(document.createElement('li'), { textContent: p });
    li.style.setProperty('--letras', Math.max(p.length, 8));
    return li;
  }));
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
