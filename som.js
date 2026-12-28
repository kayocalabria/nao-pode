// Sons do jogo, iguais no aparelho principal e nos convidados. Feitos na hora, sem arquivo de áudio.
export const som = { ligado: true };
let audio;
/** O navegador só libera o som depois de um toque: chame dentro de um. */
export function ligarAudio() {
  audio ??= new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
}
function nota(freq, inicio, dur, tipo = 'triangle', vol = 0.2) {
  if (!som.ligado || !audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + inicio;
  o.type = tipo; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur);
}
export const tocar = {
  acertou() { nota(660, 0, .12); nota(990, .09, .22); },
  naopode() { nota(140, 0, .5, 'sawtooth', .28); nota(147, 0, .5, 'square', .16); },
  pulou() { nota(330, 0, .08); },
  tique() { nota(880, 0, .05, 'square', .07); },
  fim() { [523, 415, 330].forEach((f, i) => nota(f, i * .16, .3, 'square', .14)); },
  vitoria() { [523, 659, 784, 1047].forEach((f, i) => nota(f, i * .12, .35)); },
};
/** Som da mudança entre dois estados da sala, ou null. meu: esta pessoa dá as dicas ou fiscaliza; os outros só ouvem o fim. */
export function somDaMudanca(antes, agora, meu) {
  if (!antes) return null;
  if (agora.fase === 'fim') return antes.fase === 'fim' ? null : 'vitoria';
  if (antes.fase !== 'jogo') return null;
  if (agora.fase === 'resumo') return 'fim';
  if (agora.fase !== 'jogo' || !meu || agora.numero === antes.numero) return null;
  const ganhou = [0, 1].find((t) => agora.pontos[t] > antes.pontos[t]);
  return ganhou === undefined ? 'pulou' : ganhou === agora.time ? 'acertou' : 'naopode'; // desfazer soa como pular
}
