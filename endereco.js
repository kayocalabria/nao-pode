// O site publicado só entrega arquivos e nunca dorme; a sala fica noutro endereço, que pode levar até um minuto para acordar.
// Em qualquer outro lugar (computador, rede de casa), o próprio servidor entrega o jogo e cuida da sala.
export const SERVIDOR = location.hostname === 'naopode.onrender.com' ? 'https://naopode-sala.onrender.com/' : '';
