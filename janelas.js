// Janelas iguais no aparelho principal e nos convidados: regras do jogo e integrantes de cada time.
import { el } from './carta.js';

/** Abre sempre no começo do texto, mesmo se o navegador rolar até o botão focado. */
export function abrirJanela(d) {
  d.showModal();
  d.scrollTop = 0;
}

const regras = el('dialog', { id: 'regras' });
regras.setAttribute('aria-labelledby', 'regras-titulo');
regras.innerHTML = `
  <h2 id="regras-titulo" tabindex="-1" autofocus>Como jogar</h2>
  <p>Dividam-se em dois times. Em cada rodada, uma pessoa dá dicas para o próprio time adivinhar a palavra do topo da carta, sem dizer nenhuma das cinco proibidas.</p>
  <p>Alguém do time adversário fiscaliza: acompanha a carta e aperta “Não pode!” se ouvir uma das proibidas.</p>
  <h3>Como se vence</h3>
  <p>Os times se revezam, uma rodada cada. Vence quem tiver mais pontos depois que alguém chegar à pontuação combinada e os dois times tiverem jogado o mesmo número de rodadas. Se der empate, a partida continua.</p>
  <h3>Como dar dicas</h3>
  <ul>
    <li><b>Uma palavra por vez.</b> Cada dica é uma palavra só.</li>
    <li><b>Sem formar frases.</b> Não vale emendar uma dica na outra até virar uma frase.</li>
    <li><b>Nada que venha da palavra.</b> A dica não pode ser parte da palavra nem da mesma família. Para “Flores”, não pode “Floricultura”. Para “Moto”, não pode “Motoqueiro”.</li>
    <li><b>Só falando.</b> Não pode fazer mímica, imitar sons, soletrar, rimar nem usar outro idioma.</li>
  </ul>
  <p>Quebrou uma dessas regras? Vale como palavra proibida.</p>
  <h3>Botões</h3>
  <dl>
    <div><dt class="verde">Acertou</dt><dd>Um ponto para quem está jogando.</dd></div>
    <div><dt class="vermelha">Não pode!</dt><dd>Falou uma palavra proibida: um ponto para o outro time.</dd></div>
    <div><dt class="clara">Pular</dt><dd>Troca a carta e ninguém pontua. Só aparece se for permitido ao criar a partida.</dd></div>
  </dl>
  <h3>Formas de jogar</h3>
  <details class="mais">
    <summary>No mesmo aparelho</summary>
    <p>Em “Jogar”, escolha “Só neste aparelho”. Não precisa de internet depois que o jogo carregou.</p>
    <p><b>Quem dá as dicas</b> fica com o aparelho e vê a carta. O resto do time não pode olhar a tela.</p>
    <p><b>Quem fiscaliza</b> é do time adversário: fica ao lado, acompanha a carta e aperta “Não pode!” se ouvir uma das proibidas.</p>
    <p>Quando o tempo acabar, confiram as palavras da rodada. Resultado errado? Toque no botão ao lado da palavra até aparecer o certo. Depois, toquem em “Revisamos, passar a vez” e entreguem o aparelho para o outro time.</p>
    <p>Para o jogo dizer de quem é a vez, coloque os nomes da turma ao criar a partida.</p>
    <p>Mais gente quer acompanhar? Entre as rodadas, “Usar mais aparelhos” abre uma sala sem perder o placar.</p>
  </details>
  <details class="mais">
    <summary>Em vários aparelhos</summary>
    <p>Em “Jogar”, escolha “Cada um no seu aparelho”. A turma entra pelo QR Code ou pelo código, e todos acompanham o placar e o cronômetro. Precisa de internet.</p>
    <p><b>Quem dá as dicas</b> vê a carta e os botões na própria tela. A cada rodada vai a próxima pessoa do time, e o time pode trocar antes de começar.</p>
    <p><b>Quem fiscaliza</b> é do time adversário: vê a mesma carta, tem o botão “Não pode!” e responde aos pedidos para pular. É a primeira pessoa do time a entrar, até alguém trocar.</p>
    <p>Na criação da partida, dá para cada um escolher o time ou deixar o jogo sortear. Toque no nome de um time para ver quem está nele.</p>
    <p>No fim da rodada, os times veem as palavras. Se um resultado estiver errado, quem fiscaliza pede a troca, e o aparelho que abriu a sala aprova ou recusa. Para seguir, esse aparelho ou quem vai dar as próximas dicas toca em “Revisamos, passar a vez”.</p>
  </details>
  <p>Nas duas formas, “Mudar temas” troca as cartas entre as rodadas, sem mexer no placar.</p>
  <form method="dialog"><button class="placa preta">Entendi</button></form>`;

const janelaTime = el('dialog', { id: 'integrantes' });
janelaTime.setAttribute('aria-labelledby', 'integrantes-titulo');
const tituloTime = el('h2', { id: 'integrantes-titulo', tabIndex: -1, autofocus: true }), corpoTime = el('div');
const fechar = el('form', { method: 'dialog' }, el('button', { className: 'placa preta', textContent: 'Fechar' }));
janelaTime.append(tituloTime, corpoTime, fechar);

document.body.append(regras, janelaTime);
for (const b of document.querySelectorAll('[data-regras]')) b.addEventListener('click', () => abrirJanela(regras));

/** Quem está no time: celulares na sala, quem joga no aparelho principal e nomes sorteados que ainda não entraram. */
export function integrantes({ pessoas = [], principal, juizes = [], lista = [], comSala = true }, time) {
  const juiz = juizes[time]?.presente ? juizes[time] : null;
  const gente = pessoas.filter((p) => p.time === time).map((p) => ({ nome: p.nome, nota: juiz?.n === p.n ? 'fiscaliza' : '' }));
  if (principal?.time === time) gente.push({ nome: principal.nome, nota: juiz ? 'aparelho principal' : comSala ? 'fiscaliza, aparelho principal' : '' });
  const dentro = new Set([...pessoas, principal].map((p) => p?.nome));
  for (const l of lista) if (l.time === time && !dentro.has(l.nome)) gente.push({ nome: l.nome, nota: comSala ? 'sem aparelho na sala' : '' });
  return gente;
}
export function listaDoTime(dados, time) {
  const gente = integrantes(dados, time);
  if (!gente.length) return el('p', { textContent: 'Ninguém neste time ainda.' });
  return el('ul', { className: `gente ${time ? 'amarelo' : 'azul'}` }, ...gente.map(({ nome, nota }) => el('li', {}, nome, ...(nota ? [el('small', { textContent: nota })] : []))));
}
export function abrirTime(dados, time) {
  tituloTime.textContent = dados.times[time];
  corpoTime.replaceChildren(listaDoTime(dados, time));
  abrirJanela(janelaTime);
}
