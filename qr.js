// QR Code em modo byte, correção L, versões 1 a 5 (até 106 caracteres): basta para o link da sala.
const VERSOES = [[19, 7], [34, 10], [55, 15], [80, 20], [108, 26]]; // [bytes de dados, bytes de correção]
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = (x << 1) ^ (x & 128 ? 0x11d : 0); }
const vezes = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function correcao(dados, n) {
  let gerador = [1];
  for (let i = 0; i < n; i++) {
    const g = [...gerador, 0];
    gerador.forEach((c, j) => { g[j + 1] ^= vezes(c, EXP[i]); });
    gerador = g;
  }
  const resto = Array(n).fill(0);
  for (const b of dados) {
    const f = b ^ resto.shift();
    resto.push(0);
    for (let j = 0; j < n; j++) resto[j] ^= vezes(gerador[j + 1], f);
  }
  return resto;
}

/** Devolve a matriz [linha][coluna] de verdadeiro (preto) e falso (branco). */
export function qr(texto) {
  const entrada = new TextEncoder().encode(texto);
  const v = VERSOES.findIndex(([d]) => entrada.length + 2 <= d);
  if (v < 0) throw new Error('Texto longo demais para o QR Code');
  const [nDados, nCorrecao] = VERSOES[v], n = 21 + 4 * v;

  const bytes = [];
  let sobra = 4; // indicador do modo byte; tudo anda meio byte por causa dele
  for (const b of [entrada.length, ...entrada, 0]) { bytes.push((sobra << 4) | (b >> 4)); sobra = b & 15; }
  for (let i = 0; bytes.length < nDados; i++) bytes.push(i % 2 ? 0x11 : 0xec);
  bytes.push(...correcao(bytes, nCorrecao));

  const m = Array.from({ length: n }, () => Array(n).fill(null));
  const quadro = (cl, cc, raio, claros) => {
    for (let l = cl - raio; l <= cl + raio; l++) for (let c = cc - raio; c <= cc + raio; c++) {
      if (l >= 0 && c >= 0 && l < n && c < n) m[l][c] = !claros.includes(Math.max(Math.abs(l - cl), Math.abs(c - cc)));
    }
  };
  quadro(3, 3, 4, [2, 4]); quadro(3, n - 4, 4, [2, 4]); quadro(n - 4, 3, 4, [2, 4]);
  if (v) quadro(n - 7, n - 7, 2, [1]);
  for (let i = 8; i < n - 8; i++) m[6][i] = m[i][6] = i % 2 === 0;
  for (let i = 0; i < 15; i++) {
    const bit = (0b111011111000100 >> i & 1) === 1; // formato: correção L, máscara 0
    if (i < 6) m[i][8] = bit; else if (i < 8) m[i + 1][8] = bit; else if (i === 8) m[8][7] = bit; else m[8][14 - i] = bit;
    if (i < 8) m[8][n - 1 - i] = bit; else m[n - 15 + i][8] = bit;
  }
  m[n - 8][8] = true;

  let i = 0;
  for (let direita = n - 1; direita > 0; direita -= 2) {
    if (direita === 6) direita = 5;
    const sobe = ((direita + 1) & 2) === 0;
    for (let k = 0; k < n; k++) for (const c of [direita, direita - 1]) {
      const l = sobe ? n - 1 - k : k;
      if (m[l][c] !== null) continue;
      m[l][c] = ((bytes[i >> 3] >> (7 - (i & 7)) & 1) === 1) !== ((l + c) % 2 === 0);
      i++;
    }
  }
  return m;
}
