// Cria elementos sem usar HTML em texto, para nada digitado por alguém virar código.
export function el(tag, props = {}, ...filhos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k in n && !k.startsWith('aria') && k !== 'list') n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...filhos.flat().filter((f) => f !== null && f !== undefined && f !== false));
  return n;
}
export const $ = (s, raiz = document) => raiz.querySelector(s);
export const $$ = (s, raiz = document) => [...raiz.querySelectorAll(s)];

export class Falha extends Error {
  constructor(mensagem, status, campo) { super(mensagem); this.status = status; this.campo = campo; }
}
export async function pedir(caminho, corpo, extra = {}) {
  let r;
  try {
    r = await fetch(caminho, corpo === undefined ? { cache: 'no-store', headers: extra } : { method: 'POST', headers: { 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(corpo) });
  } catch {
    throw new Falha('Sem conexão. Confira a internet e tente de novo.', 0);
  }
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Falha(json.erro ?? 'Algo falhou. Tente de novo.', r.status, json.campo);
  return json;
}

export { reais } from './modelos.js';
export function lerReais(t) {
  const s = String(t).replace(/[^\d.,]/g, '');
  if (!s) return null;
  // "1.234,50", "12,5", "12.50" e "12" viram centavos
  const n = s.includes(',') ? s.replaceAll('.', '').replace(',', '.') : /\.\d{1,2}$/.test(s) ? s : s.replaceAll('.', '');
  return /^\d+(\.\d{1,2})?$/.test(n) ? Math.round(Number(n) * 100) : null;
}
const relogio = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
export const hora = (ms) => relogio.format(ms).replace(':', 'h');
export function mostrarTelefone(d) {
  if (!d) return '';
  return `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}`;
}
export const PAGAMENTO = { pix: 'Pix', cartao: 'Cartão', dinheiro: 'Dinheiro' };

// Mantém a tela atualizada. Se a conexão ao vivo cair, volta a consultar sozinha.
export function aoVivo(caminho, atualizar, aoMudarConexao = () => {}) {
  const fonte = new EventSource(caminho);
  let caiu = false;
  fonte.onmessage = atualizar;
  fonte.onopen = () => { if (caiu) atualizar(); caiu = false; aoMudarConexao(true); };
  fonte.onerror = () => { caiu = true; aoMudarConexao(false); };
  const reserva = setInterval(() => { if (caiu) atualizar(); }, 20_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) atualizar(); });
  return () => { fonte.close(); clearInterval(reserva); };
}
