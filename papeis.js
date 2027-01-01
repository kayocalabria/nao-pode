// Quem faz o quê na rodada, igual em todos os aparelhos: placar com o time da vez, painel "Nesta rodada" e janela de troca.
import { el } from './carta.js';
import { abrirJanela } from './janelas.js';

/** Atualiza no lugar: trocar os botões a cada mensagem perderia o toque. */
export function pintarTimes(alvo, { times, pontos, jogando }, aoTocar) {
  if (!alvo.children.length) alvo.append(...[0, 1].map((i) => el('button', { type: 'button', onclick: () => aoTocar(i) }, el('span'), el('b'), el('small', { textContent: 'Jogando' }))));
  [...alvo.children].forEach((b, i) => {
    b.className = `${i ? 'amarelo' : 'azul'}${jogando === i ? ' jogando' : ''}`;
    b.children[0].textContent = times[i];
    b.children[1].textContent = pontos[i];
    b.setAttribute('aria-label', `${times[i]}: ${pontos[i]}${jogando === i ? ', jogando' : ''}. Ver integrantes`);
  });
}

/** dicas e fiscal: { nome, time, trocar }; `nome` vazio quando o jogo não sabe quem é, `trocar` só para quem pode. */
export function pintarPapeis(alvo, dicas, fiscal) {
  const chave = JSON.stringify([dicas, fiscal].map((p) => [p.nome, p.time, !!p.trocar]));
  if (alvo.dataset.chave === chave) return; // não redesenha embaixo do dedo
  alvo.dataset.chave = chave;
  const linha = (rotulo, { nome, time, trocar }, acao) => el('li', {},
    el('div', {}, el('small', { textContent: rotulo }), el('b', { textContent: nome || 'Alguém do time' }), el('small', { textContent: time })),
    ...(trocar ? [el('button', { type: 'button', className: 'mini', textContent: 'Trocar', ariaLabel: acao, onclick: trocar })] : []));
  alvo.replaceChildren(el('h2', { textContent: 'Nesta rodada' }),
    el('ul', {}, linha('Dá as dicas', dicas, 'Trocar quem dá as dicas'), linha('Fiscaliza', fiscal, 'Trocar quem fiscaliza')),
    el('p', { textContent: `${fiscal.nome || 'Quem fiscaliza'} aperta “Não pode!” se ouvir uma palavra proibida.` }));
}

/** Bloco fixo no pé da tela: quem joga agora e o botão de seguir ou, para quem não pode tocar, por quem se espera. time null = nenhum time. */
export function pintarDoca(alvo, { time = null, sobre = '', nome = '', quem = '', botao = '', espera = '' }) {
  const [s, n, q, b, p] = alvo.children;
  alvo.hidden = false;
  alvo.className = `doca ${time === null ? '' : time ? 'amarelo' : 'azul'}`;
  b.className = `placa ${time === null ? 'verde' : time ? 'preta' : 'clara'}`;
  for (const [e, texto] of [[s, sobre], [n, nome], [q, quem], [b, botao], [p, espera]]) {
    e.hidden = !texto;
    if (e.textContent !== texto) e.textContent = texto;
  }
}

const janela = el('dialog', { id: 'escolher' }), tituloJanela = el('h2', { id: 'escolher-titulo', tabIndex: -1, autofocus: true }), texto = el('p'), lista = el('div', { className: 'acoes' });
janela.setAttribute('aria-labelledby', 'escolher-titulo');
janela.append(tituloJanela, texto, lista, el('form', { method: 'dialog' }, el('button', { className: 'placa clara', textContent: 'Voltar' })));
document.body.append(janela);
/** gente: [{ n, nome }]; n null é quem está com o aparelho principal. */
export function escolherPessoa({ titulo, nomeTime, time, gente }, aoEscolher) {
  tituloJanela.textContent = titulo;
  texto.textContent = gente.length ? `Escolha alguém de “${nomeTime}”.` : `Ninguém mais de “${nomeTime}” está na sala. Peça para entrarem com o código.`;
  lista.replaceChildren(...gente.map((p) => el('button', { type: 'button', className: `papel ${time ? 'amarelo' : 'azul'}`, textContent: p.nome, onclick: () => { janela.close(); aoEscolher(p); } })));
  abrirJanela(janela);
}
