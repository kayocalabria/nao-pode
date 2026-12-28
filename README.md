# 🚫 Não Pode!

Divida a turma em dois times e faça o seu adivinhar a palavra em azul antes que o tempo acabe, sem dizer nenhuma das cinco palavras proibidas em branco. Cada dica é uma palavra só. Acertou, ponto do seu time. Escapou uma proibida? O adversário aperta **“Não pode!”** e o ponto é dele. Vence quem fizer mais pontos.

### ▶️ Jogue grátis, sem instalar nada: **https://naopode.onrender.com**

> ⚡ **O jogo abre na hora.** Só a sala, usada para jogar com vários aparelhos, pode levar cerca de 1 minuto na primeira vez: ela usa um servidor no plano gratuito do Render, que desliga depois de 15 minutos sem uso. Ele começa a acordar assim que você abre o jogo, e a tela mostra uma contagem com o tempo estimado.

## 🎲 O que tem no jogo

- **1.365 cartas em 7 temas:** Não Pode, Nostalgia anos 80 e 90, Futebol, Geek, Bíblia, Desafio extremo e Só para maiores.
- **Do seu jeito:** cronômetro de 15 segundos a 5 minutos; partida até 10, 20 ou 30 pontos, outro valor de 1 a 999, ou sem limite; pular carta é opcional.
- **Times livres ou sorteados:** cada um escolhe o seu, ou o jogo sorteia.
- **Fim da rodada:** reveja as palavras que saíram e corrija um resultado marcado errado.
- **Celular, tablet ou computador:** depois da primeira visita, funciona até sem internet (menos a sala, que precisa de conexão).

## 📱 Um aparelho ou vários

Toque em **Jogar** e escolha:

- **Só neste aparelho:** passem o aparelho para quem vai dar as dicas em cada rodada. Com os times sorteados por nomes, o jogo diz de quem é a vez.
- **Cada um no seu aparelho:** abra uma sala e chame a turma. Quem entra aponta a câmera para o QR Code, ou toca em **Entrar em uma sala** e lê o QR Code ou digita o código de 4 caracteres.

Na sala, cada rodada tem dois papéis, e a tela mostra o nome e o time de cada um:

- **Quem dá as dicas** recebe a carta no próprio aparelho. A cada rodada vai a próxima pessoa do time. Dá para trocar antes de começar ou desligar essa troca automática em **Mais opções**.
- **Quem fiscaliza** é do time adversário, vê a mesma carta e aperta “Não pode!” de onde estiver. O time também pode trocar.

Os outros acompanham o placar e o cronômetro. Nos 10 segundos finais, a tela avisa e os aparelhos compatíveis vibram.

## 📲 Instalar

O jogo ganha um ícone, abre em tela cheia e funciona sem internet, menos a sala. O botão **Instalar**, na tela inicial, mostra o passo a passo do seu aparelho.

- **iPhone e iPad:** toque em Compartilhar (o quadrado com a seta para cima) e em **Adicionar à Tela de Início**.
- **Android:** toque em **Instalar** no jogo ou, no menu ⋮ do navegador, em **Instalar app** ou **Adicionar à tela inicial**.
- **Computador:** no Chrome ou no Edge, clique no ícone de instalar, no fim da barra de endereço. No Safari do Mac, abra o menu **Arquivo** e clique em **Adicionar ao Dock**.

## 📜 Regras das dicas

- Uma palavra por vez, sem emendar várias para formar uma frase.
- Nada que venha da própria palavra: se a carta é “Flores”, “Floricultura” não pode.
- Só vale falar: sem mímica, sons, soletrar, rimar ou usar outro idioma.

## 💻 Rodar no seu computador

Precisa do [Node.js](https://nodejs.org) 20 ou mais novo. Não há dependências para instalar.

```bash
git clone https://github.com/kayocalabria/nao-pode.git
cd nao-pode
npm start
```

Depois, abra `http://localhost:4173`. Para rodar os testes: `./dev/testar.sh`. Os testes de tela abrem o jogo no Google Chrome, sem janela, e precisam do Node 22 ou mais novo; sem eles, são pulados.

## 🗂️ Como o projeto é organizado

HTML, CSS e JavaScript puros, sem etapa de build.

| Arquivo | O que faz |
|---|---|
| `cartas/*.txt` | Uma carta por linha: `Resposta: a, b, c, d, e`. Para criar cartas, edite o arquivo |
| `jogo.js` | Regras: baralho, placar, sorteio e fim de partida |
| `app.js` | Telas, cronômetro e sons do aparelho principal |
| `carta.js`, `janelas.js`, `alerta.js`, `qr.js` | Desenho da carta, janelas de regras e integrantes, aviso dos 10 segundos e QR Code |
| `som.js` | Sons do jogo, em todos os aparelhos |
| `papeis.js` | Quem dá as dicas e quem fiscaliza em cada rodada |
| `espera.js` | Contagem enquanto o servidor da sala acorda |
| `leitor.js`, `jsqr.js` | Leitor de QR Code pela câmera |
| `entrar.html`, `entrar.js` | Tela de quem entra na sala |
| `sala.js`, `servidor.js` | Comunicação da sala entre os aparelhos |
| `endereco.js` | Endereço do servidor da sala no site publicado |
| `sw.js` | Funcionamento sem internet |

### Como está publicado

São dois serviços gratuitos no Render, a partir deste mesmo repositório:

- **Site estático** ([naopode.onrender.com](https://naopode.onrender.com)): entrega as telas e as cartas, e nunca dorme.
- **Servidor da sala** (`servidor.js`, Node): repassa as mensagens entre os aparelhos. A variável `SITE` diz a ele onde está o jogo. As salas ficam só na memória, então ele precisa rodar em uma única instância.

No seu computador, `npm start` faz os dois papéis.

## 💡 Inspiração

Inspirado no [Não Pode, da Party Games](https://playpartygames.com.br/products/nao-pode), e no Mega Senha, da Estrela. É um projeto de fã, gratuito e sem vínculo com as marcas.

O leitor de QR Code usa a biblioteca [jsQR](https://github.com/cozmo/jsQR), com licença Apache 2.0 ([texto](licencas/jsqr.txt)).
