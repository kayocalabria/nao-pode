#!/bin/sh
# Testes locais. Uso: ./dev/testar.sh   (não há build; --build é aceito e ignorado)
cd "$(dirname "$0")/.." || exit 1
falhou=0
passo() {  # passo "nome" comando...
  nome=$1; shift
  if "$@" >/tmp/testar.$$ 2>&1; then echo "ok     $nome"
  else echo "FALHOU $nome"; tail -n 25 /tmp/testar.$$; falhou=1; fi
  rm -f /tmp/testar.$$
}
for f in *.js; do passo "sintaxe $f" node --check "$f"; done
passo "regras e cartas" node --test dev/jogo.test.mjs
passo "sala e QR Code" node --test dev/sala.test.mjs
if [ -x "${CHROME:=/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}" ] && node -e 'process.exit(typeof WebSocket === "undefined" ? 1 : 0)'; then
  export CHROME; passo "telas no Chrome" node --test dev/telas.test.mjs
else echo "PULADO telas no Chrome: precisa do Google Chrome e do Node 22 ou mais novo"; fi
[ "$falhou" = 0 ] && echo "Tudo certo." || echo "Há verificações falhando."
exit $falhou
