import { $, $$, el, pedir } from './util.js';
import { cartao, esc, etiqueta, ficha, foto, reais, selo } from './modelos.js';
import { cadaSai, economia, falta, naUnidade, rotulo, totalDe } from './precos.js';
import { buscar, eSintoma } from './busca.js';
import { situarBairro } from './bairros.js';
export { buscar, eSintoma, procurar } from './busca.js';

// ---- Dados da loja. Quando o dono muda algo no painel, a página aberta se atualiza sozinha ----
const buscarLoja = () => pedir('/api/loja').then((l) => ({ ...l, achar: new Map(l.produtos.map((p) => [p.slug, p])) }));
export let loja = buscarLoja();
loja.catch(() => {});
const aoMudar = new Set();
export const aoMudarLoja = (f) => aoMudar.add(f);
function pintar({ achar, produtos, faixa }) {
  const f = $('#faixa-texto'); if (f && faixa && f.textContent !== faixa) f.textContent = faixa;
  for (const n of $$('[data-cartao]')) { const p = achar.get(n.dataset.cartao); if (p) { const h = cartao(p); const t = document.createElement('template'); t.innerHTML = h; if (!t.content.firstElementChild.isEqualNode(n)) n.replaceWith(t.content); } else (n.closest('li') ?? n).remove(); }
  for (const n of $$('[data-etiqueta]')) { const p = achar.get(n.dataset.etiqueta), t = document.createElement('div'); t.innerHTML = p ? etiqueta(p, n.dataset.curto) : `<span class="etiqueta-nome">${esc(n.dataset.curto)}</span><span class="etiqueta-por falta">Saiu do site</span>`; if (t.innerHTML !== n.innerHTML) n.innerHTML = t.innerHTML; }
  for (const n of $$('[data-ficha]')) { const p = achar.get(n.dataset.ficha), t = document.createElement('div'); t.innerHTML = p ? ficha(p) : '<h1>Este produto saiu do site</h1><p>Ligue para o balcão ou escolha outro.</p><a class="botao" href="/produtos">Ver produtos</a>'; if (t.innerHTML !== n.innerHTML) n.innerHTML = t.innerHTML; }
  const of = $('#ofertas'); if (of) { const l = produtos.filter((p) => p.desconto && p.disponivel).slice(0, 12); of.hidden = !l.length; const atual = $$('[data-cartao]', of).map((n) => n.dataset.cartao).join(); if (atual !== l.map((p) => p.slug).join()) $('.trilho', of).innerHTML = l.map((p) => `<li>${cartao(p)}</li>`).join(''); const n = produtos.filter((p) => p.desconto && p.disponivel).length; $('#n-ofertas').textContent = ` (${n})`; }
}
// Mudou o valor de algo que já está na sacola: a pessoa fica sabendo na hora
function avisarMudanca(antes, d) {
  for (const i of itens) { const a = antes?.achar.get(i.slug), p = d.achar.get(i.slug); if (!a || !p) continue; const x = totalDe(a.preco, i.qtd, a.desconto), y = totalDe(p.preco, i.qtd, p.desconto);
    if (a.disponivel && !p.disponivel) return avisar(`${p.nome} acabou de ficar em falta`, 5000); if (x !== y) return avisar(`${p.nome} na sua sacola: de ${reais(x)} para ${reais(y)}`, 5000); }
}
export async function recarregarLoja() { const nova = buscarLoja(); try { const antes = await loja.catch(() => null), d = await nova; loja = nova; pintar(d); aoMudar.forEach((f) => f(d)); avisarMudanca(antes, d); return d; } catch { return null; } }
// Uma conexão só, e apenas com a aba visível: abas esquecidas não seguram conexões
let fonte = null, ligada = false;
const ouvirLoja = () => {
  if (document.hidden) { fonte?.close(); fonte = null; return; }
  if (fonte) return; if (ligada) recarregarLoja();
  fonte = new EventSource('/api/loja/eventos'); fonte.onmessage = recarregarLoja; fonte.onopen = () => { if (ligada) recarregarLoja(); ligada = true; };
};
if (!document.body.classList.contains('p-corpo')) { document.addEventListener('visibilitychange', ouvirLoja); addEventListener('pagehide', () => { fonte?.close(); fonte = null; }); addEventListener('pageshow', (e) => { if (e.persisted) ouvirLoja(); }); loja.then(ouvirLoja, ouvirLoja); }

// ---- Sacola, guardada neste aparelho ----
const CHAVE = 'vf-sacola';
const ler = (k, padrao) => { try { return JSON.parse(localStorage.getItem(k)) ?? padrao; } catch { return padrao; } };
const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* navegação privada: vale só nesta página */ } };
let itens = ler(CHAVE, []).filter((i) => i && (typeof i.slug === 'string' || typeof i.nome === 'string') && Number.isInteger(i.qtd) && i.qtd > 0 && i.qtd <= 50);
const ouvintes = new Set();
export const sacola = {
  itens: () => itens,
  mudar(fn) { itens = fn(itens).slice(0, 30); gravar(CHAVE, itens); ouvintes.forEach((f) => f()); },
  por(slug, qtd = 1) { this.mudar((l) => l.some((i) => i.slug === slug) ? l.map((i) => i.slug === slug ? { ...i, qtd: Math.min(50, i.qtd + qtd) } : i) : [...l, { slug, qtd }]); },
  escrever(nome) { this.mudar((l) => l.some((i) => i.nome?.toLowerCase() === nome.toLowerCase()) ? l : [...l, { nome, qtd: 1 }]); },
  qtd(n, q) { this.mudar((l) => q < 1 ? l.filter((_, i) => i !== n) : l.map((x, i) => i === n ? { ...x, qtd: Math.min(50, q) } : x)); },
  limpar() { this.mudar(() => []); },
  aoMudar(f) { ouvintes.add(f); }
};
export async function resumo() {
  const { achar } = await loja;
  const linhas = itens.map((i) => ({ ...i, p: i.slug ? achar.get(i.slug) : null }));
  return { linhas, total: linhas.reduce((s, l) => s + (l.p ? totalDe(l.p.preco, l.qtd, l.p.desconto) : 0), 0), poupa: linhas.reduce((s, l) => s + (l.p ? economia(l.p.preco, l.qtd, l.p.desconto) : 0), 0), escritos: linhas.some((l) => !l.p), receita: linhas.some((l) => l.p?.receita), falta: linhas.some((l) => l.p && !l.p.disponivel), qtd: itens.reduce((s, i) => s + i.qtd, 0) };
}
addEventListener('storage', (e) => { if (e.key === CHAVE || e.key === null) { itens = ler(CHAVE, []); ouvintes.forEach((f) => f()); } });

// ---- Pedidos feitos neste aparelho ----
export const meus = { ler: () => ler('vf-pedidos', []), acesso(token) { return this.ler().find((p) => p.token === token)?.acesso ?? ''; }, guardar(token, codigo, acesso) { const ja = this.ler().find((p) => p.token === token); if (ja && (!acesso || ja.acesso === acesso)) return; gravar('vf-pedidos', [{ token, codigo, em: ja?.em ?? Date.now(), acesso: acesso ?? '' }, ...this.ler().filter((p) => p.token !== token)].slice(0, 20)); }, tirar(token) { gravar('vf-pedidos', this.ler().filter((p) => p.token !== token)); } };

const recado = $('#recado');
let relogio;
if (recado) recado.popover = 'manual'; // camada mais alta: aparece por cima da sacola aberta
export function avisar(t, tempo) { if (!recado) return; if (recado.matches(':popover-open')) recado.hidePopover(); recado.textContent = t; recado.showPopover(); clearTimeout(relogio); relogio = setTimeout(() => recado.hidePopover(), tempo ?? 2600); }
export const icone = (n) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', `/img/icones.svg#${n}`); s.append(u); return s; };

// ---- Lista de itens (gaveta e finalização usam a mesma) ----
export function listaDeItens({ linhas }) {
  return el('ul', {}, linhas.map((l, n) => {
    const mini = el('div', { class: 'mini' }); if (l.p) mini.innerHTML = foto(l.p, { largura: 72 }); else mini.append(icone('pedidos'));
    const nome = l.p?.nome ?? l.nome ?? 'Produto fora do catálogo';
    const d = l.p?.desconto, poupa = l.p ? economia(l.p.preco, l.qtd, d) : 0, f = l.p?.disponivel ? falta(d, l.qtd) : null;
    return el('li', { class: `linha-item${poupa ? ' com-oferta' : ''}` }, mini,
      el('strong', {}, nome, el('small', {}, l.p ? (l.p.disponivel ? l.p.detalhe : 'Em falta. Tire para continuar.') : 'O balcão procura e informa o preço')),
      el('button', { type: 'button', class: 'elo', 'aria-label': `Tirar ${nome}`, onclick: () => { sacola.qtd(n, 0); avisar('Item retirado da sacola'); } }, 'Tirar'),
      el('div', {}, el('div', { class: 'qtd' }, el('button', { type: 'button', 'aria-label': `Menos um ${nome}`, onclick: () => sacola.qtd(n, l.qtd - 1) }, '−'), el('output', { 'aria-label': 'Quantidade' }, String(l.qtd)), el('button', { type: 'button', 'aria-label': `Mais um ${nome}`, onclick: () => sacola.qtd(n, l.qtd + 1) }, '+'))),
      el('b', {}, poupa ? el('s', {}, el('span', { class: 'so-leitor' }, 'De '), reais(l.p.preco * l.qtd)) : null, l.p ? reais(totalDe(l.p.preco, l.qtd, d)) : 'Preço a confirmar'),
      d && (poupa || f) ? el('p', { class: 'linha-oferta' }, poupa ? el('span', { class: 'selo' }, naUnidade(d) ? 'Com desconto' : rotulo(d)) : null, f ? el('button', { type: 'button', class: 'completar', onclick: () => sacola.qtd(n, l.qtd + f.n) }, f.texto) : null) : null);
  }));
}
export function campoLivre() {
  const entrada = el('input', { class: 'entrada', id: 'livre', maxLength: 120, autocomplete: 'off', placeholder: 'Nome, marca e quantidade' });
  return el('form', { class: 'escrever', onsubmit: (e) => { e.preventDefault(); const v = entrada.value.trim(); if (v.length > 1) { sacola.escrever(v); avisar('O balcão vai procurar para você'); } } }, el('label', { htmlFor: 'livre' }, 'Não achou no site? Escreva aqui'), entrada, el('button', { class: 'botao claro' }, 'Incluir'), el('small', {}, 'O balcão confere o preço. Se for remédio com receita, o farmacêutico confere antes.'));
}

// ---- Gaveta ----
const gaveta = $('#gaveta');
async function desenhar() {
  const botao = $('#sacola-resumo');
  let r; try { r = await resumo(); } catch { return; }
  $('#abrir-sacola')?.classList.toggle('cheia', r.qtd > 0);
  if (botao) { const palavra = (x) => el('span', { class: 'palavra' }, x); botao.replaceChildren(...(r.qtd ? [String(r.qtd), palavra(r.qtd === 1 ? ' item' : ' itens')] : [palavra('Sacola')])); $('#abrir-sacola').setAttribute('aria-label', r.qtd ? `Sacola com ${r.qtd} ${r.qtd === 1 ? 'item' : 'itens'}` : 'Sacola vazia'); }
  if (!gaveta?.open) return;
  const foco = document.activeElement?.getAttribute?.('aria-label');
  $('#gaveta-corpo').replaceChildren(r.linhas.length ? listaDeItens(r) : el('div', { class: 'vazio' }, el('p', {}, 'Sua sacola está vazia. Escolha um produto ou escreva o que precisa.')), campoLivre());
  $('#gaveta-pe').replaceChildren(...(r.linhas.length ? [r.poupa ? el('p', { class: 'poupa' }, 'Você economiza', el('b', {}, reais(r.poupa))) : null, el('p', { class: 'somar' }, r.escritos ? 'Itens com preço' : 'Produtos', el('strong', {}, reais(r.total))), el('p', { class: 'nota' }, r.escritos ? 'Falta o preço dos itens que você escreveu. O balcão informa e você aprova.' : 'Entrega ou retirada você escolhe no próximo passo.'), el('a', { class: 'botao', href: '/finalizar' }, 'Continuar')].filter(Boolean) : []));
  if (foco) [...$$('button', gaveta)].find((b) => b.getAttribute('aria-label') === foco)?.focus();
}
sacola.aoMudar(desenhar); aoMudarLoja(desenhar); desenhar();
$('#abrir-sacola')?.addEventListener('click', () => { gaveta.showModal(); desenhar(); });
gaveta?.addEventListener('click', (e) => { if (e.target === gaveta || e.target.closest('[data-fechar]')) gaveta.close(); });

// ---- Pôr na sacola, com o produto voando até ela ----
const calmo = matchMedia('(prefers-reduced-motion: reduce)');
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-por]'); if (!b) return;
  const { achar } = await loja.catch(() => ({ achar: new Map() })); const p = achar.get(b.dataset.por); if (!p) return avisar('Sem conexão. Tente de novo.');
  if (!p.disponivel) return avisar(`${p.nome} acabou de ficar em falta`);
  const n = Number(b.dataset.qtd) || 1, ja = sacola.itens().find((i) => i.slug === p.slug)?.qtd ?? 0; sacola.por(p.slug, n > 1 ? Math.max(1, n - ja % n) : 1);
  const f = falta(p.desconto, ja + n); avisar(n === 1 && f ? `${p.nome} na sacola. ${f.texto}!` : `${p.nome} está na sacola`);
  const origem = b.closest('.lugar, .cartao, .ficha, .palco')?.querySelector(`img[src="${p.foto}"]`); const alvo = $('#abrir-sacola');
  if (!origem || !alvo || calmo.matches) return;
  const a = origem.getBoundingClientRect(), z = alvo.getBoundingClientRect(); const v = origem.cloneNode(); v.removeAttribute('style'); v.className = 'voo'; Object.assign(v.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` }); document.body.append(v);
  const dx = z.left + z.width / 2 - a.left - a.width / 2, dy = z.top + z.height / 2 - a.top - a.height / 2;
  v.animate([{ transform: 'none' }, { transform: `translate(${dx * .5}px, ${dy * .5 - 70}px) scale(.6) rotate(8deg)`, offset: .5 }, { transform: `translate(${dx}px, ${dy}px) scale(.08)`, opacity: .5 }], { duration: 650, easing: 'cubic-bezier(.45,0,.4,1)' }).onfinish = () => { v.remove(); alvo.classList.remove('pulsa'); void alvo.offsetWidth; alvo.classList.add('pulsa'); };
});

// ---- Busca ----
// O termo fica só nesta aba: não vai para o endereço da página, para o título nem para o servidor.
export const termo = { pegar() { try { const v = sessionStorage.getItem('vf-busca') ?? ''; sessionStorage.removeItem('vf-busca'); return v; } catch { return ''; } }, deixar(v) { try { sessionStorage.setItem('vf-busca', v); return true; } catch { return false; } } };
export const pedirAoBalcao = (v) => { sacola.escrever(v.slice(0, 120)); $('#abrir-sacola').click(); };
const q = $('#q'), caixa = $('#sugestoes');
if (q) {
  let sel = -1, vez = 0; // fechou enquanto os produtos chegavam: a lista não reabre por cima da página
  const fechar = () => { vez++; caixa.hidden = true; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); sel = -1; };
  const abrir = async () => {
    const v = q.value.trim(); if (v.length < 2) return fechar(); const minha = ++vez; let produtos; try { ({ produtos } = await loja); } catch { return fechar(); } if (minha !== vez || q.value.trim() !== v) return; sel = -1;
    const { lista, aproximado, semApresentacao } = buscar(produtos, v, { digitando: true }), r = lista.slice(0, 6);
    if (r.length) { caixa.innerHTML = `${aproximado ? '<p class="parecidos" role="status">Não achei exatamente isso. Os mais parecidos:</p>' : ''}<ul role="listbox" aria-label="Sugestões">${r.map((p, i) => `<li role="presentation"><a class="sugestao c-${p.corredor}" role="option" aria-selected="false" id="s${i}" tabindex="-1" href="/produto/${esc(p.slug)}">${foto(p, { largura: 46 })}<span>${esc(p.nome)}<small>${esc(p.detalhe)}${p.corredor === 'remedios' && p.ativo ? ` · ${esc(p.ativo)}` : ''}</small>${p.receita ? '<em>Exige receita</em>' : ''}</span>${naUnidade(p.desconto) ? `<b class="oferta">${reais(cadaSai(p.preco, p.desconto))}</b>` : `<b>${reais(p.preco)}</b>`}${selo(p)}</a></li>`).join('')}</ul>`; }
    else if (semApresentacao) caixa.replaceChildren(el('p', { role: 'status' }, el('strong', {}, 'Não encontrei essa apresentação. '), 'Confira o que escreveu, fale com o farmacêutico ou peça ao balcão.'), el('button', { type: 'button', class: 'botao claro', onclick: () => { fechar(); pedirAoBalcao(v); } }, `Pedir “${v}” ao balcão`));
    else caixa.replaceChildren(el('p', {}, eSintoma(v) ? 'Para sintomas, fale com o farmacêutico antes de escolher um remédio. O telefone está no topo.' : `Não achei “${v}”. Escreva na sacola e o balcão procura.`));
    caixa.hidden = false; q.setAttribute('aria-expanded', 'true');
  };
  const limpar = $('#busca-limpar'), verLimpar = () => { limpar.hidden = !q.value; }; limpar.addEventListener('click', () => { q.value = ''; verLimpar(); fechar(); q.focus(); }); verLimpar(); setTimeout(verLimpar, 400);
  q.addEventListener('input', () => { verLimpar(); abrir(); }); q.addEventListener('focus', () => { verLimpar(); abrir(); });
  q.addEventListener('keydown', (e) => { const o = $$('[role=option]', caixa); if (e.key === 'Escape') { fechar(); return; } if (caixa.hidden || !o.length) return; if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + o.length + (sel < 0 && e.key === 'ArrowUp' ? 1 : 0)) % o.length; o.forEach((x, i) => x.setAttribute('aria-selected', String(i === sel))); q.setAttribute('aria-activedescendant', o[sel].id); o[sel].scrollIntoView({ block: 'nearest' }); } else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); location.href = o[sel].href; } });
  $('#busca').addEventListener('focusout', (e) => { if (!e.currentTarget.contains(e.relatedTarget)) fechar(); });
  $('#busca').addEventListener('submit', (e) => { e.preventDefault(); const v = q.value.trim().slice(0, 80); if (!v) return q.focus(); fechar(); if (location.pathname === '/produtos') { if (document.dispatchEvent(new CustomEvent('vf-busca', { detail: v, cancelable: true }))) termo.deixar(v); return; } termo.deixar(v); location.href = '/produtos'; });
}

// ---- Consulta de entrega: resposta aqui mesmo, sem sair da página ----
const consulta = $('#consulta');
if (consulta) {
  const resposta = $('#consulta-resposta'), campo = $('#consulta-bairro');
  const responder = async () => { const nome = campo.value.trim(); if (nome.length < 2) { resposta.className = 'aviso'; resposta.textContent = nome ? 'Escreva o nome do bairro.' : ''; return; } let r; try { r = situarBairro((await loja).entrega.bairros, nome); } catch { resposta.textContent = 'Sem conexão. Tente de novo ou ligue.'; return; } resposta.className = `aviso${r.caso === 'sim' ? ' sim' : ''}`; resposta.textContent = r.texto; try { sessionStorage.setItem('vf-bairro', nome); } catch { /* sem armazenamento */ } };
  document.addEventListener('click', (e) => { const a = e.target.closest('[data-consulta]'); if (!a) return; e.preventDefault(); consulta.showModal(); if (matchMedia('(hover: hover)').matches) campo.focus(); });
  $('#consulta-form').addEventListener('submit', (e) => { e.preventDefault(); responder(); });
  consulta.addEventListener('click', (e) => { if (e.target === consulta || e.target.closest('[data-fechar]')) consulta.close(); });
}

// ---- Topo e logo ----
const topo = $('#topo');
if (topo) addEventListener('scroll', () => topo.classList.toggle('solto', scrollY > 50), { passive: true });
$('.topo .marca')?.addEventListener('click', (e) => { if (location.pathname === '/') { e.preventDefault(); scrollTo({ top: 0, behavior: calmo.matches ? 'auto' : 'smooth' }); } });

// Trocas de página interrompidas são normais (clique rápido): não viram erro no console
for (const n of ['pageswap', 'pagereveal']) addEventListener(n, (e) => { const t = e.viewTransition; if (t) [t.ready, t.finished, t.updateCallbackDone].forEach((x) => x?.catch(() => {})); });
// A foto do produto cresce até a página dele
document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="/produto/"]'); if (!a) return; $$('[data-vai]').forEach((i) => { i.style.viewTransitionName = ''; delete i.dataset.vai; }); const i = a.closest('.cartao, .lugar, .sugestao')?.querySelector('img'); if (i && !$('.ficha')) { i.style.viewTransitionName = 'produto'; i.dataset.vai = ''; } }, true);

// ---- Ficha: voltar para a lista de onde a pessoa veio, com filtro e posição ----
const voltar = $('#voltar-lista'); if (voltar) try { const u = sessionStorage.getItem('vf-lista'); if (u?.startsWith('/produtos')) { voltar.href = u; voltar.addEventListener('click', () => { sessionStorage.setItem('vf-voltando', '1'); termo.deixar(sessionStorage.getItem('vf-lista-q') ?? ''); }); } } catch { /* sem armazenamento */ }

// ---- Arrastar com o mouse e setas ----
export function arrastavel(lista) {
  let x0 = null, s0 = 0, v = 0, ux = 0;
  lista.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || e.button || e.target.closest('button')) return; x0 = ux = e.clientX; s0 = lista.scrollLeft; v = 0; });
  addEventListener('pointermove', (e) => { if (x0 === null) return; if (Math.abs(e.clientX - x0) > 5) lista.classList.add('arrasta'); v = e.clientX - ux; ux = e.clientX; if (lista.classList.contains('arrasta')) lista.scrollLeft = s0 - (e.clientX - x0); });
  const soltar = () => { if (x0 === null) return; x0 = null; const passo = () => { if (x0 !== null || Math.abs(v) < .6) return; lista.scrollLeft -= v; v *= .93; requestAnimationFrame(passo); }; if (lista.classList.contains('arrasta')) { if (!calmo.matches) passo(); setTimeout(() => lista.classList.remove('arrasta'), 30); } };
  addEventListener('pointerup', soltar); addEventListener('pointercancel', soltar); lista.addEventListener('dragstart', (e) => e.preventDefault());
}
$$('[data-rolar]').forEach((b) => { const alvo = document.getElementById(b.dataset.alvo), d = Number(b.dataset.rolar); const ver = () => { b.disabled = d < 0 ? alvo.scrollLeft < 8 : alvo.scrollLeft > alvo.scrollWidth - alvo.clientWidth - 8; }; b.addEventListener('click', () => alvo.scrollBy({ left: d * alvo.clientWidth * .7, behavior: calmo.matches ? 'auto' : 'smooth' })); alvo.addEventListener('scroll', ver, { passive: true }); addEventListener('resize', ver); ver(); });
$$('.trilho').forEach(arrastavel);
