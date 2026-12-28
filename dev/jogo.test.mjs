import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEMAS, lerCartas, lerMeta, montarBaralho, normal, oQueFalta, placar, pontosDaRodada, terminou } from '../jogo.js';

const r = (time, ...res) => ({ time, cartas: res.map((x) => ({ res: x })) });

test('não pode dá ponto para o outro time e pular não pontua', () => {
  assert.deepEqual(placar([r(0, 'acertou', 'naopode', 'pulou'), r(1, 'naopode', 'acertou', 'acertou')]), [2, 3]);
});

test('partida só termina com rodadas iguais, meta batida e sem empate', () => {
  assert.equal(terminou([r(0, 'acertou', 'acertou')], 2), false);
  assert.equal(terminou([r(0, 'acertou', 'acertou'), r(1)], 2), true);
  assert.equal(terminou([r(0, 'acertou'), r(1, 'acertou')], 1), false);
  assert.equal(terminou([r(0, 'acertou'), r(1)], 0), false);
  assert.equal(terminou([], 10), false);
});

test('pontuação digitada aceita só inteiros de 1 a 999', () => {
  assert.deepEqual(['1', '15', ' 999 ', '007'].map(lerMeta), [1, 15, 999, 7]);
  assert.deepEqual(['', '0', '000', '-5', '1000', '1,5', '1e2', 'dez'].map(lerMeta), Array(8).fill(null));
  assert.match(oQueFalta([r(0)], 1, ['Azul', 'Amarelo']), /até 1 ponto\./);
});

test('fim da rodada mostra os pontos e explica por que a partida continua', () => {
  const t = ['Azul', 'Amarelo'];
  assert.equal(pontosDaRodada(r(0, 'acertou', 'acertou', 'naopode', 'pulou'), t), 'Azul: +2 · Amarelo: +1');
  assert.equal(pontosDaRodada(r(1, 'pulou'), t), 'Ninguém pontuou.');
  assert.match(oQueFalta([r(0, 'acertou')], 2, t), /até 2 pontos/);
  assert.match(oQueFalta([r(0, 'acertou', 'acertou')], 2, t), /Falta a rodada do Amarelo/);
  assert.match(oQueFalta([r(0, 'acertou'), r(1, 'acertou')], 1, t), /Empate/);
  assert.match(oQueFalta([r(0)], 0, t), /sem limite/);
  assert.equal(oQueFalta([r(0, 'acertou'), r(1)], 1, t), '');
});

test('baralho não repete resposta e põe as já vistas no fim', () => {
  const c = (resposta) => ({ resposta, proibidas: [] });
  const b = montarBaralho([[c('Pão'), c('Gato')], [c('PÃO'), c('Lua')]], new Set(['gato']));
  assert.equal(b.length, 3);
  assert.equal(b[2].resposta, 'Gato');
});

for (const { id } of TEMAS) {
  test(`cartas de ${id}: 5 proibidas, sem repetição`, () => {
    const cartas = lerCartas(readFileSync(new URL(`../cartas/${id}.txt`, import.meta.url), 'utf8'));
    assert.ok(cartas.length >= 100);
    const vistas = new Set();
    for (const { resposta, proibidas } of cartas) {
      assert.ok(resposta && !vistas.has(normal(resposta)), `resposta vazia ou repetida: ${resposta}`);
      vistas.add(normal(resposta));
      assert.equal(proibidas.length, 5, resposta);
      assert.equal(new Set(proibidas.map(normal)).size, 5, `proibida repetida: ${resposta}`);
      assert.ok(proibidas.every((p) => p && normal(p) !== normal(resposta)), resposta);
    }
  });
}

test('sorteio divide todo mundo em times iguais, sem repetir nome', async () => {
  const { nomesDe, dividir, menorTime } = await import('../jogo.js');
  assert.deepEqual(nomesDe(' Ana, bia\n\nANA; Bartolomeu Fernandes ,'), ['Ana', 'bia', 'Bartolomeu Fer']);
  for (let n = 2; n < 12; n++) {
    const s = dividir(Array.from({ length: n }, (_, i) => i)), um = s.filter(([, t]) => t === 1).length;
    assert.equal(new Set(s.map(([i]) => i)).size, n);
    assert.ok(Math.abs(n - 2 * um) <= 1);
  }
  assert.deepEqual([menorTime([2, 1]), menorTime([0, 3]), menorTime([1, 1], () => .9)], [1, 0, 1]);
});

test('rodízio passa por todo mundo na ordem, e quem chega depois joga uma vez e entra na fila', async () => {
  const { proximo } = await import('../jogo.js');
  const ultima = {}, jogou = [];
  let gente = ['ana', 'bia', 'caio'];
  for (let i = 0; i < 9; i++) {
    if (i === 4) gente = [...gente, 'duda'];
    if (i === 7) gente = gente.filter((g) => g !== 'caio');
    const n = proximo(gente, ultima);
    ultima[n] = i; jogou.push(n);
  }
  assert.deepEqual(jogou, ['ana', 'bia', 'caio', 'ana', 'duda', 'bia', 'caio', 'ana', 'duda']);
  assert.equal(proximo([], {}), undefined);
});
