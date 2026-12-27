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
  <p>Alguém do time adversário acompanha a carta para fiscalizar.</p>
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
  <h3>Com vários celulares</h3>
  <p>Em “Abrir sala”, todos entram com o próprio celular e acompanham o placar e o cronômetro. Em “Sortear times”, dá para cada um escolher o time, sortear quando a pessoa entra ou sortear a partir dos nomes. Toque no nome de um time para ver quem está nele.</p>
  <p>Quem dá as dicas vê a carta e os botões no próprio celular. O time escolhe quem vai ser antes de cada rodada.</p>
  <p>Na vez do adversário, o juiz de cada time vê a mesma carta, com o botão “Não pode!”. Ele também responde aos pedidos para pular e pode passar o posto em “Alterar juiz”.</p>
  <p>Quem abriu a sala também pode jogar, em “Jogar com este aparelho”. Entre as rodadas, “Mudar temas” troca as cartas sem mexer no placar nem na sala.</p>
  <p>No fim da rodada, os times veem as palavras. Se um resultado estiver errado, o juiz pede a troca, e o aparelho principal aprova ou recusa.</p>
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
  const gente = pessoas.filter((p) => p.time === time).map((p) => ({ nome: p.nome, nota: juiz?.n === p.n ? 'juiz' : '' }));
  if (principal?.time === time) gente.push({ nome: principal.nome, nota: juiz ? 'aparelho principal' : 'juiz, aparelho principal' });
  const dentro = new Set([...pessoas, principal].map((p) => p?.nome));
  for (const l of lista) if (l.time === time && !dentro.has(l.nome)) gente.push({ nome: l.nome, nota: comSala ? 'sem celular na sala' : '' });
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
