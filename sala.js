// Lado do aparelho principal: publica o placar na sala e recebe os toques de quem fiscaliza e de quem dá as dicas.
import { SERVIDOR } from './endereco.js';

const LETRAS = 'BCDFGHJKLMNPQRSTVWXZ23456789'; // sem vogais nem 0, 1, I, O: fácil de ditar
const sortear = (n) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => LETRAS[x % LETRAS.length]).join('');

/** situacao: 'fechada' | 'abrindo' | 'aberta' | 'sem-conexao' */
export const sala = { codigo: null, chave: null, link: null, situacao: 'fechada', juizes: [null, null], pessoas: [], total: 0, desde: 0 }; // desde: quando pediu para abrir
const ACORDAR = 90_000; // até aqui, a falta de resposta é o servidor acordando
const limite = () => AbortSignal.timeout(20_000); // um pedido sem resposta (a rede trocou) travaria a sala para sempre
let ligacoes, fonte, enviando = false, pendente = false, repetir;

export function configurar(l) { ligacoes = l; }

export function abrir(salva) {
  Object.assign(sala, { codigo: salva?.codigo ?? sortear(4), chave: salva?.chave ?? sortear(24), link: null, situacao: 'abrindo', juizes: [null, null], pessoas: [], total: 0, desde: Date.now() });
  ligacoes.mudou();
  publicar();
}
export function fechar() {
  if (sala.codigo) fetch(`${SERVIDOR}sala/${sala.codigo}`, { method: 'DELETE', headers: { 'x-chave': sala.chave } }).catch(() => {});
  clearTimeout(repetir);
  fonte?.close(); fonte = null;
  Object.assign(sala, { codigo: null, chave: null, link: null, situacao: 'fechada', juizes: [null, null], pessoas: [], total: 0 });
  ligacoes.mudou();
}

async function mandar(acao, dados) {
  try { return (await fetch(`${SERVIDOR}sala/${sala.codigo}/${acao}`, { method: 'POST', headers: { 'x-chave': sala.chave }, body: JSON.stringify(dados) })).ok; } catch { return false; }
}
/** Muda o time de quem já está na sala: [[número, time], ...]. Devolve se chegou ao servidor. */
export const mandarTimes = (times) => mandar('times', { times });
/** Troca quem fiscaliza por um time; para null, fica com quem joga neste aparelho. */
export const mandarFiscal = (time, para) => mandar('juiz', { time, para });

// Um envio por vez, sempre com o estado mais novo.
export async function publicar() {
  if (!sala.codigo) return;
  pendente = true;
  if (enviando) return;
  enviando = true;
  clearTimeout(repetir);
  await null; // espera a tela terminar de mudar
  while (pendente && sala.codigo) {
    pendente = false;
    const { codigo, chave } = sala;
    let espera = 60_000; // de minuto em minuto reenvia: mantém o servidor acordado e recria a sala se ele reiniciar
    try {
      const r = await fetch(`${SERVIDOR}sala/${codigo}`, { method: 'PUT', headers: { 'x-chave': chave }, body: JSON.stringify(ligacoes.estado()), signal: limite() });
      if (codigo !== sala.codigo) continue;
      if (r.status === 409) { sala.codigo = sortear(4); pendente = true; fonte?.close(); fonte = null; continue; }
      if (!r.ok) throw new Error(r.status);
      const { rede } = await r.json();
      const link = new URL(`entrar.html?sala=${codigo}`, rede ? `${rede}/` : location.href).href;
      if (sala.situacao !== 'aberta' || sala.link !== link) { Object.assign(sala, { link, situacao: 'aberta' }); ligacoes.mudou(); }
      if (!fonte) await escutar();
    } catch {
      if (codigo !== sala.codigo) continue;
      if (sala.situacao !== 'sem-conexao' && (sala.situacao !== 'abrindo' || Date.now() - sala.desde > ACORDAR)) { sala.situacao = 'sem-conexao'; ligacoes.mudou(); }
      espera = 3000;
    }
    repetir = setTimeout(publicar, espera);
  }
  enviando = false;
}
// A chave vai no cabeçalho e volta um passe que abre uma conexão só: assim ela não fica em registros de endereços.
async function escutar() {
  const { codigo, chave } = sala;
  const r = await fetch(`${SERVIDOR}sala/${codigo}/passe`, { method: 'POST', headers: { 'x-chave': chave }, body: '{}', signal: limite() });
  if (codigo !== sala.codigo) return;
  if (!r.ok) throw new Error(r.status);
  const { passe } = await r.json();
  if (codigo !== sala.codigo) return;
  const f = fonte = new EventSource(`${SERVIDOR}sala/${codigo}/eventos?passe=${passe}`);
  f.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.tipo === 'presenca') { sala.juizes = m.juizes; sala.pessoas = m.pessoas; sala.total = m.total; ligacoes.mudou(); }
    else ligacoes.comando(m);
  };
  f.onerror = () => { // o passe já foi usado: em vez da reconexão do navegador, pede outro
    f.close();
    if (f !== fonte) return;
    fonte = null;
    clearTimeout(repetir);
    repetir = setTimeout(publicar, 2000);
  };
}
