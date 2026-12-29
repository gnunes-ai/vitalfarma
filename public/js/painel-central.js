// O que todas as telas do painel usam: quem entrou, chamadas ao servidor, gaveta lateral e botão de segurar.
import { $, el, pedir } from './util.js';
import { avisar, icone } from './comum.js';

export const estado = { conta: null, pedidos: [], hoje: {}, aberto: true, desvio: 0 };
export const dono = () => estado.conta?.papel === 'dono';
export const agora = () => Date.now() + estado.desvio;
export const dinheiro = (v) => (v / 100).toFixed(2).replace('.', ',');
export const guarda = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* sem armazenamento */ } return null; };
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

let aoSair = () => {}; export const definirSaida = (f) => { aoSair = f; };
// Sessão vencida ou conta desativada: volta para a entrada
export async function chamar(caminho, corpo) { try { return await pedir(`/api/painel${caminho}`, corpo); } catch (e) { if (e.status === 401) aoSair(); throw e; } }
export const tentar = async (f) => { try { return await f(); } catch (e) { avisar(e.message); return null; } };

// ---- Gaveta ----
export const gaveta = $('#detalhe');
let foco = null, aoFechar = null;
gaveta.addEventListener('close', () => { sujo = null; aoFechar?.(); aoFechar = null; if (foco?.isConnected) foco.focus(); else if (foco?.dataset?.id) $(`[data-id="${foco.dataset.id}"]`)?.focus(); });
// Formulário com algo escrito não fecha sozinho: X, toque fora, Escape e o Voltar do celular perguntam antes.
let sujo = null, perguntando = false, marcado = false;
export async function fecharComCuidado() {
  if (!gaveta.open || perguntando) return; if (!sujo?.()) return gaveta.close();
  perguntando = true; const descarta = await perguntar('Descartar o que você escreveu?', 'Nada foi salvo ainda.', 'Descartar', 'Continuar editando'); perguntando = false; if (descarta) { sujo = null; gaveta.dispatchEvent(new Event('descartado')); gaveta.close(); }
}
let comecouFora = false; gaveta.addEventListener('pointerdown', (e) => { comecouFora = e.target === gaveta; }); gaveta.addEventListener('click', (e) => { if (e.target === gaveta && comecouFora) fecharComCuidado(); });
gaveta.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); fecharComCuidado(); } });
gaveta.addEventListener('cancel', (e) => { if (e.target === gaveta && sujo?.()) { e.preventDefault(); fecharComCuidado(); } });
gaveta.addEventListener('input', () => { if (!marcado && sujo?.()) { marcado = true; history.pushState({ gaveta: true }, ''); } }); // dá ao Voltar algo para desfazer antes de sair da tela
addEventListener('popstate', () => { if (!marcado) return; marcado = false; if (gaveta.open && sujo?.()) { marcado = true; history.pushState({ gaveta: true }, ''); fecharComCuidado(); } });
// Pergunta curta por cima de tudo. Devolve true só no botão de confirmar; Escape e toque fora valem como "não".
export function perguntar(titulo, texto, sim, nao = 'Voltar', { perigo = true } = {}) {
  return new Promise((r) => { const d = el('dialog', { class: 'pergunta', 'aria-labelledby': 'pg-t', 'aria-describedby': 'pg-x' }, el('h2', { id: 'pg-t' }, titulo), el('div', { id: 'pg-x' }, ...[texto].flat().map((x) => (typeof x === 'string' ? el('p', {}, x) : x))), el('div', { class: 'pergunta-pe' }, el('button', { type: 'button', class: 'botao claro', autofocus: true, onclick: () => d.close() }, nao), el('button', { type: 'button', class: `botao${perigo ? '' : ' verde'}`, onclick: () => d.close('sim') }, sim)));
    d.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); d.close(); } }); d.addEventListener('cancel', (e) => e.stopPropagation()); d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); d.addEventListener('close', (e) => { e.stopPropagation(); d.remove(); r(d.returnValue === 'sim'); }); document.body.append(d); d.showModal(); });
}
export function abrirGaveta(titulo, partes, fechar, { rascunho } = {}) {
  if (!gaveta.open) foco = document.activeElement; aoFechar = fechar ?? null; marcado = false;
  if (rascunho === true) { let mexeu = false; const f = partes.find((x) => x?.tagName === 'FORM') ?? partes[0]; for (const n of ['input', 'change']) f.addEventListener(n, () => { mexeu = true; }); sujo = () => mexeu; } else sujo = rascunho ?? null;
  gaveta.replaceChildren(el('div', { class: 'gaveta-topo' }, el('h2', { id: 'd-titulo' }, titulo), el('button', { type: 'button', class: 'redondo', 'aria-label': 'Fechar', onclick: fecharComCuidado }, icone('fechar'))), ...partes);
  if (!gaveta.open) gaveta.showModal();
}

// ---- Segurar para confirmar ----
// Um toque só avisa; é preciso manter apertado até encher. Funciona com dedo, mouse, Enter e espaço.
export function segurar(rotulo, fazer, { classe = '', simbolo = 'lixo', ms = 1200 } = {}) {
  const texto = el('span', {}, rotulo), b = el('button', { type: 'button', class: `segurar ${classe}`, 'aria-description': 'Segure para confirmar' }, el('i', { 'aria-hidden': 'true' }), icone(simbolo), texto);
  const curto = rotulo.length < 10; // botão pequeno mantém o tamanho para não fugir do dedo
  b.style.setProperty('--tempo', `${ms}ms`); let t = 0, volta = 0, meu = false;
  const agir = async () => { t = 0; b.classList.remove('segurando'); b.disabled = true; navigator.vibrate?.(40); try { await fazer(); } catch (e) { avisar(e.message); } finally { b.disabled = false; texto.textContent = rotulo; } };
  const aperta = () => { if (t || b.disabled) return; meu = true; clearTimeout(volta); if (curto) b.style.width = `${b.offsetWidth}px`; else b.style.minWidth = `${b.offsetWidth}px`; texto.textContent = curto ? 'Segure' : 'Continue segurando'; b.classList.add('segurando'); t = setTimeout(agir, ms); };
  const solta = () => { if (!t) return; clearTimeout(t); t = 0; b.classList.remove('segurando'); if (curto) { texto.textContent = 'Segure'; avisar('Segure o botão até encher para confirmar'); } else texto.textContent = 'Segure até encher'; volta = setTimeout(() => { texto.textContent = rotulo; }, 1800); };
  b.addEventListener('pointerdown', (e) => { if (e.button === 0) aperta(); }); for (const x of ['pointerup', 'pointercancel', 'pointerleave', 'blur']) b.addEventListener(x, solta);
  b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) aperta(); } else if (e.key === 'Escape' && t) { e.preventDefault(); solta(); } }); b.addEventListener('keyup', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); solta(); } });
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  // Leitor de tela dispara o clique sem apertar: nesse caso, uma pergunta faz o papel do segurar
  b.addEventListener('click', () => { if (meu) { meu = false; return; } if (confirm(`${rotulo}. Confirma?`)) agir(); });
  return b;
}

// Aviso com um botão, para desfazer
export function avisarVoltando(texto, rotulo, fazer) { avisar(texto, 7000); $('#recado').append(el('button', { type: 'button', onclick: () => { $('#recado').hidePopover(); tentar(fazer); } }, rotulo)); }

// ---- Peças de formulário ----
export const campo = (id, rotulo, props = {}, { classe = '', dica } = {}) => el('div', { class: `campo ${classe}` }, el('label', { htmlFor: `c-${id}` }, rotulo), el('input', { class: 'entrada', id: `c-${id}`, name: id, autocomplete: 'off', ...props }), dica ? el('p', { class: 'nota' }, dica) : null);
export const chave = (rotulo, ligada, aoMudar, props = {}) => el('label', { class: 'chave' }, el('input', { type: 'checkbox', role: 'switch', checked: ligada, onchange: aoMudar, ...props }), el('i', { 'aria-hidden': 'true' }), el('span', {}, rotulo));
export const segmentos = (nome, opcoes, atual, aoMudar) => el('fieldset', { class: 'segmentos' }, el('legend', { class: 'so-leitor' }, nome), opcoes.map(([v, t]) => el('label', {}, el('input', { type: 'radio', name: `s-${nome}`, value: v, checked: v === atual, onchange: () => aoMudar(v) }), el('span', {}, t))));
export const vazio = (texto, ...mais) => el('div', { class: 'p-vazio' }, el('p', {}, texto), ...mais);
export function mostrarErro(form, erro, e) { erro.textContent = e.message; const c = e.campo && form.elements[e.campo]; if (c) { c.setAttribute?.('aria-invalid', 'true'); c.focus?.(); } else erro.scrollIntoView({ block: 'nearest' }); }
