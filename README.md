# Não Pode

Versão web, para uso pessoal, do jogo de palavras proibidas da Party Games. Um aparelho principal, passado de mão em mão, e, se quiserem, uma sala para os outros celulares: cada pessoa entra com nome e time e vê o placar e o cronômetro, quem dá as dicas recebe a carta e os botões no próprio celular (o time escolhe quem é antes de cada rodada), e o juiz do time adversário vê a mesma carta e aperta “Não pode!” do próprio celular. Quem abre a sala também pode entrar num time com o próprio nome: dá as dicas ou fiscaliza no aparelho principal. Pular carta vem desligado; ao criar a partida dá para permitir e escolher se o juiz adversário precisa autorizar. Temas e pulo podem mudar entre as rodadas, em “Mudar temas”, sem perder o placar nem a sala. No fim da rodada, os times veem as palavras e as proibidas; o juiz pode pedir a troca de um resultado, e só o aparelho principal aprova. Funciona no celular, no computador e, depois da primeira visita, sem internet.

- `cartas/*.txt`: uma carta por linha, `Resposta: a, b, c, d, e`. Para criar cartas, basta editar o arquivo.
- `jogo.js`: regras (baralho, placar, fim de partida). `app.js`: telas, cronômetro e sons.
- `servidor.js`: entrega os arquivos e repassa as mensagens da sala (Node 20+, sem dependências, salas só em memória). `sala.js`: lado do aparelho principal. `entrar.html` e `entrar.js`: celular convidado. `carta.js`: desenho da carta nos dois. `qr.js`: QR Code. `alerta.js`: aviso visual e vibração dos últimos 10 segundos.
- `./dev/testar.sh`: testes das regras e das cartas.

Não há build: `npm start` abre em `http://localhost:4173`. Num servidor só de arquivos o jogo funciona, mas sem a sala. Para publicar, o servidor precisa rodar Node, em uma única instância.
