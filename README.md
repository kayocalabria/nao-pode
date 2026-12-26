# Não Pode

Versão web, para uso pessoal, do jogo de palavras proibidas da Party Games. Um aparelho principal, passado de mão em mão, e, se quiserem, uma sala para os outros celulares: o líder do time adversário aperta “Não pode!” do próprio celular e os demais veem o placar. Funciona no celular, no computador e, depois da primeira visita, sem internet.

- `cartas/*.txt`: uma carta por linha, `Resposta: a, b, c, d, e`. Para criar cartas, basta editar o arquivo.
- `jogo.js`: regras (baralho, placar, fim de partida). `app.js`: telas, cronômetro e sons.
- `servidor.js`: entrega os arquivos e repassa as mensagens da sala (Node 20+, sem dependências, salas só em memória). `sala.js`: lado do aparelho principal. `entrar.html` e `entrar.js`: celular convidado. `qr.js`: QR Code.
- `./dev/testar.sh`: testes das regras e das cartas.

Não há build: `npm start` abre em `http://localhost:4173`. Num servidor só de arquivos o jogo funciona, mas sem a sala. Para publicar, o servidor precisa rodar Node, em uma única instância.
