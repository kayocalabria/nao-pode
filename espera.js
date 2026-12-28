// Espera do servidor da sala, que dorme sem uso. O Render não informa quanto falta: a contagem é uma estimativa.
import { SERVIDOR } from './endereco.js';

const TOTAL = 60_000;
let acordei = 0;

/** Já começa a acordar o servidor. A hora fica na aba: quem passa do início para "Entrar em uma sala" não recomeça a contagem. */
export function acordar() {
  try { acordei = Number(sessionStorage.getItem('np-acordei')); } catch { /* aba privada: conta a partir desta página */ }
  if (Date.now() - acordei > TOTAL) {
    acordei = Date.now();
    try { sessionStorage.setItem('np-acordei', acordei); } catch { /* idem */ }
  }
  if (SERVIDOR) fetch(`${SERVIDOR}acordar`, { mode: 'no-cors' }).catch(() => {});
}
/** Milissegundos que faltam na estimativa, ou null nos 2 primeiros segundos: com o servidor acordado, a contagem nem aparece. */
export function quantoFalta(pedida, agora = Date.now(), chamado = acordei) {
  if (agora - pedida < 2000) return null;
  return Math.max(0, (pedida - chamado < TOTAL ? chamado : pedida) + TOTAL - agora);
}
/** Pinta o relógio e devolve o título e o texto da espera. */
export function pintarEspera(relogio, pedida, comeco) {
  const falta = quantoFalta(pedida);
  relogio.hidden = !falta;
  if (falta === null) return [comeco, ''];
  if (!falta) return ['Quase lá…', 'Está demorando um pouco mais. A sala abre sozinha.'];
  relogio.lastElementChild.textContent = Math.ceil(falta / 1000);
  relogio.querySelector('.anel').style.strokeDashoffset = 1 - falta / TOTAL;
  return ['Acordando a sala', 'Leva cerca de 1 minuto na primeira vez.'];
}
