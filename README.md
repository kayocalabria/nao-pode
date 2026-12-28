# 🚫 Não Pode!

Divida a turma em dois times e faça o seu adivinhar a palavra em azul antes que o tempo acabe, sem dizer nenhuma das cinco palavras proibidas em branco. Cada dica é uma palavra só. Acertou, ponto do seu time. Escapou uma proibida? O adversário aperta **“Não pode!”** e o ponto é dele. Vence quem fizer mais pontos.

### ▶️ Jogue grátis, sem instalar nada: **https://jogo-nao-pode.onrender.com**

> ⚡ **O jogo abre na hora.** Só a sala para vários celulares pode levar cerca de 1 minuto na primeira vez: ela usa um servidor no plano gratuito do Render, que desliga depois de 15 minutos sem uso. Ele começa a acordar assim que você abre o jogo.

## 🎲 O que tem no jogo

- **1.365 cartas em 7 temas:** Não Pode, Nostalgia anos 80 e 90, Futebol, Geek, Bíblia, Desafio extremo e Só para maiores.
- **Do seu jeito:** cronômetro de 15 segundos a 5 minutos; partida até 10, 20 ou 30 pontos, ou sem limite; pular carta é opcional.
- **Times livres ou sorteados:** cada um escolhe o seu, ou o jogo sorteia.
- **Fim da rodada:** reveja as palavras que saíram e corrija um resultado marcado errado.
- **Celular ou computador:** depois da primeira visita, funciona até sem internet (menos a sala, que precisa de conexão).

## 📱 Um celular ou vários

**Com um aparelho só:** passe o celular para quem vai dar as dicas em cada rodada.

**Com vários:** abra uma sala e a turma entra pelo QR Code ou pelo código de 4 caracteres.

- Quem dá as dicas recebe a carta no próprio celular.
- O juiz do time adversário vê a mesma carta e aperta “Não pode!” de onde estiver.
- Os outros acompanham o placar e o cronômetro. Nos 10 segundos finais, a tela avisa e os celulares compatíveis vibram.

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

Depois, abra `http://localhost:4173`. Para rodar os testes: `./dev/testar.sh`.

## 🗂️ Como o projeto é organizado

HTML, CSS e JavaScript puros, sem etapa de build.

| Arquivo | O que faz |
|---|---|
| `cartas/*.txt` | Uma carta por linha: `Resposta: a, b, c, d, e`. Para criar cartas, edite o arquivo |
| `jogo.js` | Regras: baralho, placar, sorteio e fim de partida |
| `app.js` | Telas, cronômetro e sons do aparelho principal |
| `carta.js`, `janelas.js`, `alerta.js`, `qr.js` | Desenho da carta, janelas de regras e integrantes, aviso dos 10 segundos e QR Code |
| `entrar.html`, `entrar.js` | Tela de quem entra na sala |
| `sala.js`, `servidor.js` | Comunicação da sala entre os celulares |
| `endereco.js` | Endereço do servidor da sala no site publicado |
| `sw.js` | Funcionamento sem internet |

### Como está publicado

São dois serviços gratuitos no Render, a partir deste mesmo repositório:

- **Site estático** ([jogo-nao-pode.onrender.com](https://jogo-nao-pode.onrender.com)): entrega as telas e as cartas, e nunca dorme.
- **Servidor da sala** (`servidor.js`, Node): repassa as mensagens entre os celulares. A variável `SITE` diz a ele onde está o jogo. As salas ficam só na memória, então ele precisa rodar em uma única instância.

No seu computador, `npm start` faz os dois papéis.

## 💡 Inspiração

Inspirado no [Não Pode, da Party Games](https://playpartygames.com.br/products/nao-pode), e no Mega Senha, da Estrela. É um projeto de fã, gratuito e sem vínculo com as marcas.
