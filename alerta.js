// Reta final da rodada, igual no aparelho principal e nos convidados: moldura pulsando e vibração.
export const FINAL = 10;
let ultimo = null;

/** Chame a cada segundo com o tempo que falta; null quando a rodada não está correndo. */
export function reta(segundos, vibrar) {
  if (segundos === ultimo) return;
  const antes = ultimo;
  ultimo = segundos;
  document.body.classList.toggle('urgente', segundos !== null && segundos <= FINAL);
  if (segundos === null || antes === null || segundos > antes) return; // só treme com o relógio andando
  if (antes > FINAL && segundos <= FINAL) vibrar([250, 100, 250]);
  else if (segundos > 0 && segundos <= 5) vibrar(90); // no zero, quem treme é o fim da rodada
}
