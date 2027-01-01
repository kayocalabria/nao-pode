// Regras do jogo, sem tela: tudo aqui é testado em dev/jogo.test.mjs.

export const TEMAS = [
  { id: 'geral', nome: 'Não Pode' },
  { id: 'nostalgia', nome: 'Nostalgia anos 80 e 90' },
  { id: 'futebol', nome: 'Futebol' },
  { id: 'geek', nome: 'Geek' },
  { id: 'biblia', nome: 'Bíblia' },
  { id: 'extremo', nome: 'Desafio extremo' },
  { id: 'maiores', nome: 'Só para maiores', adulto: true },
];

export const TEMPO = { min: 15, max: 300, passo: 15 };
export const METAS = [10, 20, 30, 0]; // 0 = sem limite
/** Pontos digitados: número inteiro de 1 a 999, ou null. */
export const lerMeta = (texto) => (/^\s*0*[1-9]\d{0,2}\s*$/.test(texto) ? Number(texto) : null);
export const emPontos = (n) => `${n} ${n === 1 ? 'ponto' : 'pontos'}`;

export const normal = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// Uma carta por linha: "Resposta: a, b, c, d, e"
export function lerCartas(texto) {
  return texto.split('\n').filter((l) => l.trim()).map((linha) => {
    const i = linha.indexOf(': ');
    return { resposta: linha.slice(0, i).trim(), proibidas: linha.slice(i + 2).split(',').map((p) => p.trim()) };
  });
}

export function embaralhar(lista, sorteio = Math.random) {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(sorteio() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Junta os temas sem repetir resposta e deixa as cartas já vistas para o fim da pilha.
export function montarBaralho(listas, vistas, sorteio) {
  const unicas = new Map();
  for (const c of listas.flat()) if (!unicas.has(normal(c.resposta))) unicas.set(normal(c.resposta), c);
  const nova = (c) => !vistas.has(normal(c.resposta));
  const todas = embaralhar([...unicas.values()], sorteio);
  return [...todas.filter(nova), ...todas.filter((c) => !nova(c))];
}

// "Acertou" pontua quem joga; "não pode" pontua o adversário; pular não vale nada.
export function placar(rodadas) {
  const p = [0, 0];
  for (const { time, cartas } of rodadas) {
    for (const { res } of cartas) {
      if (res === 'acertou') p[time]++;
      if (res === 'naopode') p[1 - time]++;
    }
  }
  return p;
}

// Só termina com os dois times tendo jogado o mesmo número de rodadas e sem empate.
export function terminou(rodadas, meta) {
  const [a, b] = placar(rodadas);
  return meta > 0 && rodadas.length > 0 && rodadas.length % 2 === 0 && a !== b && Math.max(a, b) >= meta;
}

/** Pontos que uma rodada rendeu: "Azul: +3 · Amarelo: +1". */
export function pontosDaRodada(rodada, times) {
  const p = placar([rodada]);
  return [0, 1].filter((t) => p[t]).map((t) => `${times[t]}: +${p[t]}`).join(' · ') || 'Ninguém pontuou.';
}
/** Título da revisão. `tempo` false: terminaram a rodada pela pausa. */
export const fimDaVez = ({ time, tempo }, times) => `${tempo ? 'Tempo! ' : ''}Acabou a vez do ${times[time]}`;
/** Por que a partida ainda não acabou, ou '' quando acabou. */
export function oQueFalta(rodadas, meta, times) {
  if (terminou(rodadas, meta)) return '';
  if (!meta) return 'Partida sem limite de pontos: encerrem quando quiserem.';
  const p = placar(rodadas);
  if (Math.max(...p) < meta) return `Partida até ${emPontos(meta)}.`;
  if (rodadas.length % 2) return `Alguém já chegou a ${emPontos(meta)}. Falta a rodada do ${times[1]}, para os dois times jogarem o mesmo número de rodadas.`;
  return 'Empate: a partida continua, com mais uma rodada para cada time.';
}

// ---------- Sorteio de times ----------
export const NOME_MAX = 14;
/** "Ana, Bia" ou um nome por linha; sem repetidos. */
export function nomesDe(texto) {
  const unicos = new Map();
  for (const n of texto.split(/[\n,;]+/).map((p) => p.trim().slice(0, NOME_MAX).trim())) if (n && !unicos.has(normal(n))) unicos.set(normal(n), n);
  return [...unicos.values()].slice(0, 60);
}
/** Embaralha e divide ao meio: [[item, time], ...]. Com número ímpar, a sobra também é sorteada. */
export function dividir(lista, sorteio = Math.random) {
  const primeiro = sorteio() < .5 ? 0 : 1;
  return embaralhar(lista, sorteio).map((item, i) => [item, (i + primeiro) % 2]);
}
/** Time com menos gente; empatados, sorteia. */
export const menorTime = ([a, b], sorteio = Math.random) => (a === b ? (sorteio() < .5 ? 0 : 1) : a < b ? 0 : 1);

// ---------- Rodízio ----------
/** Próximo a dar as dicas: quem deu há mais tempo. Quem nunca deu vem antes, na ordem de entrada. `ultima` guarda a última rodada de cada um. */
export const proximo = (gente, ultima = {}) => gente.reduce((a, b) => ((ultima[b] ?? -1) < (ultima[a] ?? -1) ? b : a), gente[0]);
