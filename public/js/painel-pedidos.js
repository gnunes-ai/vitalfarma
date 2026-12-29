import { $, el, pedir, lerReais, hora, mostrarTelefone, PAGAMENTO } from './util.js';
import { avisar, icone, procurar } from './comum.js';
import { reais } from './modelos.js';
import { totalDe, valorLinha } from './precos.js';
import { situarBairro } from './bairros.js';
import { abrirGaveta, agora, chamar, dinheiro, dono, estado, gaveta, guarda, plural, segurar } from './painel-central.js';
import { excluirPedidos } from './painel-excluir.js';

// A aba mostra uma etapa por vez, na ordem em que o pedido anda pela loja. Entrega vai "A caminho"; quem busca vai para "Retirada".
const ETAPAS = [
  { id: 'novos', nome: 'Novos', icone: 'sacola', vazio: 'Nenhum pedido novo' }, { id: 'separando', nome: 'Separando', icone: 'caixote', vazio: 'Nada para separar' }, { id: 'caminho', nome: 'A caminho', icone: 'moto', vazio: 'Nenhuma entrega na rua' },
  { id: 'retirada', nome: 'Retirada', icone: 'loja', vazio: 'Ninguém para buscar' }, { id: 'feitos', nome: 'Concluídos', icone: 'certo', vazio: 'Nenhum pedido concluído ainda' }
];
const lugar = (p) => ({ separando: 'separando', caminho: 'caminho', pronto: 'retirada', entregue: 'feitos', cancelado: 'feitos' })[p.status] ?? 'novos';
export const ETAPA = { novo: 'Pedido recebido', aguardando: 'Cliente precisa aprovar', separando: 'Separando', caminho: 'Saiu para entrega', pronto: 'Pronto para retirar', entregue: 'Concluído', cancelado: 'Cancelado' };
const QUEM = { cliente: 'cliente', balcao: 'balcão', entregador: 'entregador' };
export const TIPO = { entrega: ['moto', 'Entregar'], retirada: ['loja', 'Retirar na loja'] };
// Dentro de "Novos", o que depende do cliente (aprovar o total, mandar a receita) fica separado do que a equipe resolve
const comCliente = (p) => p.status === 'aguardando' || (faltaReceita(p) && Boolean(p.conferencia?.orientado));
export const naSuaVez = () => estado.pedidos.filter((p) => p.status === 'novo' && !comCliente(p)).length;
// Atalhos do Resumo: abrem a fila já filtrada, e o filtro fica até a pessoa tocar em "Voltar às etapas"
const FOCOS = { aceitar: ['Novos', (p) => p.status === 'novo' && !comCliente(p)], separar: ['Separando', (p) => p.status === 'separando'], aprovar: ['Esperando o cliente', (p) => comCliente(p)], sairam: ['A caminho ou para retirar', (p) => ['caminho', 'pronto'].includes(p.status)], atrasados: ['Atrasados', (p) => atrasado(p)] };
let etapa = null, foco = '', q = '', noDetalhe = null, vistos = null, casa = null, produtos = [], escolher = false, telefone = null; // escolher: a ficha saiu da lista e nada abre sozinho. telefone: rascunho do pedido por telefone.
const rascunhos = new Map(); // o que foi digitado em cada pedido e ainda não foi enviado; só na memória desta aba
export const focar = (f) => { const direto = { aceitar: 'novos', separar: 'separando' }[f]; foco = direto ? '' : f; if (direto) etapa = direto; q = ''; if (!gaveta.open) { noDetalhe = null; escolher = false; } };
const modo = () => (q.trim() ? 'busca' : foco ? 'foco' : 'etapa'), naLista = (p) => (q.trim() ? combina(p) : foco ? FOCOS[foco][1](p) : lugar(p) === etapa);
const calmo = matchMedia('(prefers-reduced-motion: reduce)'), SUAVE = 'cubic-bezier(.22, 1, .36, 1)';
// Tela larga: fila e pedido lado a lado. Tela estreita: o pedido abre por cima, na gaveta.
const mesa = matchMedia('(min-width: 1000px)'), aoLado = () => Boolean(casa) && mesa.matches, naGaveta = () => gaveta.open && Boolean($('.d-cabeca', gaveta)); // a gaveta também serve ao pedido por telefone e à senha: esses não podem fechar sozinhos
export const semVistos = () => { vistos = null; noDetalhe = null; q = ''; etapa = null; foco = ''; escolher = false; telefone = null; rascunhos.clear(); }; // sair da conta apaga também os rascunhos
export const atendendo = () => Boolean(noDetalhe?.tocado) && estado.pedidos.some((p) => p.id === noDetalhe.id && p.status === 'novo'); // alguém já está com um pedido novo aberto: o aviso não precisa repetir
const minutosPadrao = () => Number(guarda('vf-minutos')) || 45;
const ha = (ms) => { const m = Math.max(0, Math.floor((agora() - ms) / 60_000)); return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)} h ${m % 60} min`; };
export const atrasado = (p) => ['separando', 'caminho'].includes(p.status) && p.previsao && p.previsao < agora();
export const contar = () => { return Object.fromEntries(Object.entries(FOCOS).map(([k, [, f]]) => [k, estado.pedidos.filter(f).length])); };
const chegouAgora = (p) => vistos && !vistos.has(p.id);

// Passo que encerra o pedido pede um segundo toque
const duasVezes = (fazer) => { let certo = false; return (e) => { const b = e.currentTarget; if (certo) return fazer(b); certo = true; const antes = b.textContent; b.textContent = 'Toque de novo para confirmar'; b.classList.add('confirma'); setTimeout(() => { certo = false; if (b.isConnected && !b.disabled) { b.textContent = antes; b.classList.remove('confirma'); } }, 4000); }; };
const FINAL = 'entregue';
async function agir(p, acao, corpo, botao) {
  if (botao) botao.disabled = true;
  try { const novo = await chamar(`/pedidos/${p.id}/${acao}`, { versao: p.versao, ...corpo }); avisar(acao === 'receita' ? `${novo.codigo}: receita ${novo.conferencia.resultado}` : acao === 'triagem' ? `${novo.codigo}: resposta anotada` : acao === 'link' ? `${novo.codigo}: link trocado. O antigo parou de funcionar.` : acao === 'orientado' ? `${novo.codigo}: anotado que o cliente foi orientado` : `${novo.codigo}: ${ETAPA[novo.status].toLowerCase()}`); if (acao === 'orcamento' || (acao === 'passar' && corpo.para === 'cancelado')) rascunhos.delete(p.id); if (noDetalhe?.id === p.id) { if (encerrado(novo) && !encerrado(p)) terminou(novo); else { seguir(novo); detalhe(novo); $('.d-titulo')?.focus({ preventScroll: true }); } } await estado.atualizar(); return true; }
  catch (e) { if (botao) botao.disabled = false; const alvo = $('#d-erro'); if (alvo && noDetalhe) { alvo.textContent = e.message; const c = e.campo && $(`[data-campo="${e.campo}"]`); if (c?.closest('[hidden]')) $('.d-mudar')?.click(); c?.focus(); } else avisar(e.message); if (e.status === 409) { const era = noDetalhe?.versao; if (noDetalhe) noDetalhe.conflito = true; await estado.atualizar(); const atual = estado.pedidos.find((x) => x.id === p.id); if (noDetalhe?.id === p.id && atual && !noDetalhe.travado && (atual.versao !== p.versao || era !== noDetalhe.versao)) detalhe(atual, { mudou: noDetalhe.mudou ?? diferenca(p, atual), travar: true }); else if (!noDetalhe) avisar('Outra pessoa mexeu neste pedido agora. Confira antes de continuar.'); } return false; }
}
// O que mudou entre o que estava na tela e o que está valendo
function diferenca(a, b) {
  const l = [], ev = b.eventos.at(-1); if (a.status !== b.status) l.push(`Etapa: de “${ETAPA[a.status]}” para “${ETAPA[b.status]}”, por ${QUEM[ev.quem] ?? ev.quem}, às ${hora(ev.em)}.`);
  if (a.total !== b.total && b.total != null) l.push(a.total == null ? `Total: agora é ${reais(b.total)}.` : `Total: de ${reais(a.total)} para ${reais(b.total)}.`); if ((a.taxa ?? null) !== (b.taxa ?? null) && b.tipo === 'entrega') l.push(`Taxa de entrega: ${b.taxa ? reais(b.taxa) : 'sem taxa'}.`);
  b.itens.forEach((i, n) => { const x = a.itens[n]; if (!x) return; if (Boolean(x.falta) !== Boolean(i.falta)) l.push(`${i.nome}: ${i.falta ? 'ficou em falta' : 'voltou'}.`); else if (x.preco !== i.preco && i.preco != null) l.push(`${i.nome}: ${x.preco == null ? 'sem preço' : reais(x.preco)} para ${reais(i.preco)}.`); if (x.receita !== i.receita && !i.slug) l.push(`${i.nome}: ${i.receita ? 'é' : 'não é'} remédio com receita${b.triagem ? `, por ${b.triagem.quem}` : ''}.`); });
  if (a.conferencia?.em !== b.conferencia?.em) l.push(b.conferencia ? `Receita ${b.conferencia.resultado}, por ${b.conferencia.quem}.` : 'A conferência da receita deixou de valer.'); else if (!a.conferencia?.orientado && b.conferencia?.orientado) l.push(`Cliente orientado sobre a receita, por ${b.conferencia.orientado.quem}.`);
  if (a.token !== b.token) l.push('O link do cliente foi trocado.'); if (a.tokenEntrega !== b.tokenEntrega) l.push('O link do entregador foi trocado.'); if (a.status === b.status && a.entregador?.id !== b.entregador?.id && b.entregador?.nome) l.push(`${b.entregador.nome} está com a entrega.`); return l.length ? l : ['Um detalhe do pedido mudou.'];
}

// ---- Fila ----
const PROXIMO = { separando: (p) => p.tipo === 'entrega' ? ['caminho', 'Saiu para entrega'] : ['pronto', 'Está pronto para retirar'], caminho: () => ['entregue', 'Foi entregue'], pronto: () => ['entregue', 'Cliente retirou'] };
const RECEITA = { esperando: 'Receita a conferir', conferida: 'Receita conferida', pendente: 'Receita pendente', recusada: 'Receita recusada' }, situacaoReceita = (p) => p.conferencia?.resultado ?? 'esperando';
const encerrado = (p) => ['entregue', 'cancelado'].includes(p.status), faltaReceita = (p) => p.status === 'novo' && p.receita && situacaoReceita(p) !== 'conferida';
const totalAgora = (p) => p.total ?? (p.estimado == null ? null : p.estimado + (p.taxaPrevista ?? 0));
const duvidas = (p) => p.itens.map((i, n) => ({ ...i, n })).filter((i) => !i.slug && !i.falta && typeof i.receita !== 'boolean' && !(p.triagem && !p.itens.some((x) => typeof x.receita === 'boolean')));
const unidades = (p) => plural(p.itens.reduce((s, i) => s + (i.falta ? 0 : i.qtd), 0), 'item', 'itens');
// Só o que foge do normal ganha uma etiqueta na linha. true: algo segura o pedido e merece destaque.
function aviso(p) {
  if (rascunhos.get(p.id)?.mexido) return ['repetir', 'Você começou a mudar este pedido', false];
  if (p.status === 'aguardando') return ['conversa', 'Aprovar o total', false];
  if (faltaReceita(p)) { const r = situacaoReceita(p); return p.conferencia?.orientado ? ['receita', 'Mandar a receita', false] : ['receita', r === 'esperando' ? 'Falta conferir a receita' : `Receita ${r}: falar com o cliente`, true]; }
  if (p.status === 'separando' && p.devolvido) return ['repetir', `Voltou: ${p.devolvido.motivo.toLowerCase()}`, true];
  if (p.status === 'caminho' && p.entregador?.nome) return ['moto', `Com ${p.entregador.nome}`, false];
  if (p.status !== 'novo') return null;
  return duvidas(p).length ? ['receita', 'Pede receita?', true] : p.estimado == null ? ['alerta', 'Falta um preço', true] : p.tipo === 'entrega' && (p.taxa ?? p.taxaPrevista) == null ? ['moto', 'Falta a taxa de entrega', true] : null;
}
function tempo(p) {
  if (encerrado(p)) return ['', `${p.status === 'cancelado' ? 'cancelado' : p.tipo === 'entrega' ? 'entregue' : 'retirado'} ${hora(p.atualizado)}`];
  if (atrasado(p)) return ['ruim', `atrasado ${Math.max(1, Math.floor((agora() - p.previsao) / 60_000))} min`];
  if (['separando', 'caminho'].includes(p.status) && p.previsao) return ['', `até ${hora(p.previsao)}`];
  return [p.status === 'novo' && agora() - p.criado > 5 * 60_000 ? 'espera' : '', ha(p.status === 'novo' ? p.criado : p.eventos.at(-1).em)];
}
// A segunda linha diz só o que serve naquela etapa: quanto separar, onde entregar, quanto cobrar
function resumo(p) {
  const e = p.endereco, total = totalAgora(p);
  return { novos: p.tipo === 'entrega' ? `Entregar em ${e?.bairro ?? 'Porto Alegre'}` : 'Retirar na loja', separando: `${unidades(p)} para ${p.tipo === 'entrega' ? 'entregar' : 'retirar'}`, caminho: e?.rua ? `${e.rua}, ${e.numero}` : 'Entrega', retirada: `${unidades(p)}${total == null ? '' : `, ${reais(total)}`}`, feitos: total == null || p.status === 'cancelado' ? unidades(p) : reais(total) }[lugar(p)];
}
// Cada linha é reaproveitada enquanto não muda: a lista atualiza sem piscar e sem perder o foco
const linhas = new Map();
function linha(p) {
  const [c, t] = tempo(p), a = modo() === 'etapa' ? aviso(p) : ['', ETAPAS.find((x) => x.id === lugar(p)).nome, false], onde = resumo(p), marca = JSON.stringify([p.tipo, p.nome, p.codigo, c, t, a, onde, Boolean(p.obs)]), tem = linhas.get(p.id);
  if (tem?.marca === marca) return tem.no;
  const no = el('li', {}, el('button', { type: 'button', class: `fila-item t-${p.tipo}${chegouAgora(p) ? ' nova' : ''}`, 'data-id': p.id, 'aria-current': String(noDetalhe?.id === p.id), onclick: () => abrir(p.id) },
    el('span', { class: 'fila-tipo' }, icone(TIPO[p.tipo][0])), el('span', { class: 'fila-nome' }, el('strong', {}, p.nome), el('span', {}, p.codigo)), el('span', { class: `fila-tempo ${c}` }, t),
    el('span', { class: 'fila-onde' }, onde), p.obs && !encerrado(p) ? el('span', { class: 'fila-recado', title: 'Tem recado do cliente' }, icone('conversa'), el('span', { class: 'so-leitor' }, 'Tem recado do cliente')) : null, a ? el('span', { class: `fila-aviso${a[2] ? '' : ' leve'}` }, a[0] ? icone(a[0]) : null, a[1]) : null));
  linhas.set(p.id, { marca, no }); return no;
}
const por = (pai, nos) => { const ficam = new Set(nos); for (const x of [...pai.children]) if (!ficam.has(x)) x.remove(); let c = pai.firstElementChild; for (const n of nos) if (n === c) c = c.nextElementSibling; else pai.insertBefore(n, c); };
const simples = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), numeros = (t) => t.replace(/\D/g, '');
const combina = (p) => { const n = numeros(q); return simples(`${p.codigo} ${p.nome}`).includes(simples(q.trim())) || (n.length > 2 && numeros(p.telefone ?? '').includes(n)); };
const prazo = (p) => (p.status === 'novo' ? p.criado : p.previsao ?? p.atualizado);
// Quem espera há mais tempo, ou vence antes, vem primeiro. Encerrados: o mais recente em cima. O que depende do cliente fica por último.
const emOrdem = () => estado.pedidos.filter(naLista).sort((a, b) => encerrado(a) - encerrado(b) || (encerrado(a) ? b.atualizado - a.atualizado : comCliente(a) - comCliente(b) || prazo(a) - prazo(b)));
function irPara(id) {
  const de = ETAPAS.findIndex((x) => x.id === etapa), para = ETAPAS.findIndex((x) => x.id === id), mudou = modo() !== 'etapa' || de !== para;
  etapa = id; q = ''; foco = ''; escolher = false; $('.p-procura input', casa).value = ''; if (noDetalhe && !emOrdem().some((p) => p.id === noDetalhe.id)) noDetalhe = null;
  desenhar(); if (!noDetalhe) abrirPrimeiro(); if (mudou && !calmo.matches) $('.fila-lista', casa).animate([{ opacity: 0, transform: `translateX(${para < de ? -14 : 14}px)` }, { opacity: 1, transform: 'none' }], { duration: 220, easing: SUAVE });
}
// O pedido aberto leva a tela junto quando muda de etapa
const seguir = (p) => { if (modo() === 'etapa') etapa = lugar(p); };
function montar() {
  linhas.clear();
  const abas = el('div', { class: 'etapas', role: 'tablist', 'aria-label': 'Etapas dos pedidos', onkeydown: (e) => { const passo = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!passo && !['Home', 'End'].includes(e.key)) return; e.preventDefault(); const n = e.key === 'Home' ? 0 : e.key === 'End' ? ETAPAS.length - 1 : (ETAPAS.findIndex((x) => x.id === etapa) + passo + ETAPAS.length) % ETAPAS.length; irPara(ETAPAS[n].id); $(`[data-etapa="${etapa}"]`, abas).focus(); } },
    el('i', { class: 'etapas-marca', 'aria-hidden': 'true' }), ETAPAS.map((x) => el('button', { type: 'button', role: 'tab', id: `et-${x.id}`, 'data-etapa': x.id, 'aria-controls': 'fila-lista', onclick: () => irPara(x.id) }, icone(x.icone), el('span', {}, x.nome), el('b', {}))));
  medirAbas.disconnect(); for (const x of abas.querySelectorAll('button')) medirAbas.observe(x);
  casa.replaceChildren(el('div', { class: 'mesa' }, el('div', { class: 'mesa-topo' }, abas, el('div', { class: 'p-procura' }, icone('busca'), el('input', { class: 'entrada', type: 'search', placeholder: 'Achar pedido', 'aria-label': 'Achar pedido por nome, código ou telefone', autocomplete: 'off', value: q, oninput: (e) => { q = e.target.value; if (q.trim()) foco = ''; desenhar(); } }))),
    el('section', { class: 'fila', 'aria-label': 'Fila de pedidos' }, el('p', { class: 'fila-foco', role: 'status', hidden: true }, el('strong', {}), el('button', { type: 'button', class: 'elo', onclick: () => irPara(etapa) }, 'Voltar às etapas')), el('div', { class: 'fila-lista', id: 'fila-lista', role: 'tabpanel' }, el('ul', { class: 'fila-nossa' }), el('div', { class: 'fila-espera' }, el('h2', {}, 'Esperando o cliente ', el('b', {})), el('ul', {})), el('p', { class: 'em-dia' }), el('div', { class: 'feitos-pe' }))),
    el('section', { class: 'aberto', 'aria-label': 'Pedido aberto' })));
}
let marcaAntes = null;
function desenharEtapas(m, parada = false) {
  const abas = $('.etapas', casa), lista = $('.fila-lista', casa);
  for (const x of ETAPAS) {
    const l = estado.pedidos.filter((p) => lugar(p) === x.id), nosso = l.filter((p) => !comCliente(p)), n = nosso.length || l.length, b = $(`[data-etapa="${x.id}"]`, abas), aqui = m === 'etapa' && x.id === etapa, num = $('b', b), urgente = (x.id === 'novos' && nosso.length > 0) || l.some(atrasado);
    b.setAttribute('aria-selected', String(aqui)); b.tabIndex = x.id === etapa ? 0 : -1; b.classList.toggle('urgente', urgente); b.classList.toggle('zero', !n);
    if (num.textContent !== String(n)) { const sobe = num.textContent !== '' && n > Number(num.textContent); num.textContent = String(n); if (sobe && !calmo.matches) num.animate([{ transform: 'scale(1.45)' }, { transform: 'none' }], { duration: 420, easing: SUAVE }); }
    b.setAttribute('aria-label', `${x.nome}: ${plural(n, 'pedido', 'pedidos')}${l.some(atrasado) ? ', com atraso' : ''}`);
  }
  if (m === 'etapa') lista.setAttribute('aria-labelledby', `et-${etapa}`); else lista.removeAttribute('aria-labelledby');
  // A marca branca desliza até a etapa escolhida. Só transform: não recalcula a página.
  const marca = $('.etapas-marca', abas), alvo = $(`[data-etapa="${etapa}"]`, abas), z = { x: alvo.offsetLeft, l: alvo.offsetWidth }; marca.hidden = m !== 'etapa';
  if (!marca.hidden && z.l && (marcaAntes?.x !== z.x || marcaAntes?.l !== z.l || !marca.style.width)) { marca.style.width = `${z.l}px`; marca.style.transform = `translateX(${z.x}px)`; if (parada) for (const a of marca.getAnimations()) a.cancel(); else if (marcaAntes?.no === marca && marcaAntes.de !== etapa && !calmo.matches) marca.animate([{ transform: `translateX(${marcaAntes.x}px) scaleX(${marcaAntes.l / z.l})` }, { transform: `translateX(${z.x}px)` }], { duration: 320, easing: SUAVE }); marcaAntes = { ...z, no: marca, de: etapa }; alvo.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
}
export function desenhar() {
  if (!casa) return; const lista = $('.fila-lista', casa); if (!lista) return; if ($('.segurando', lista)) { setTimeout(desenhar, 400); return; }
  const m = modo(), daqui = emOrdem(), espera = m === 'etapa' ? daqui.filter(comCliente) : [], nossos = daqui.filter((p) => !espera.includes(p)), focoId = lista.contains(document.activeElement) ? document.activeElement.dataset?.id : null;
  desenharEtapas(m); const cabeca = $('.fila-foco', casa); cabeca.hidden = m === 'etapa'; if (m !== 'etapa') $('strong', cabeca).textContent = `${m === 'busca' ? 'Achados' : FOCOS[foco][0]}: ${daqui.length}`;
  for (const id of linhas.keys()) if (!estado.pedidos.some((p) => p.id === id)) linhas.delete(id);
  por($('.fila-nossa', lista), nossos.map(linha)); const caixa = $('.fila-espera', lista); caixa.hidden = !espera.length; $('h2 b', caixa).textContent = String(espera.length); por($('ul', caixa), espera.map(linha));
  const nada = $('.em-dia', lista), diz = nossos.length ? '' : m === 'busca' ? 'Nenhum pedido com essa busca. Os mais antigos estão no histórico.' : m === 'foco' ? 'Nenhum pedido assim agora.' : ETAPAS.find((x) => x.id === etapa).vazio;
  nada.hidden = !diz; if (nada.dataset.diz !== diz) { nada.dataset.diz = diz; nada.replaceChildren(icone('certo'), diz); }
  rodapeDeFeitos($('.feitos-pe', lista), m === 'etapa' && etapa === 'feitos', daqui); conferirAberto(daqui); marcar();
  if (focoId && document.activeElement?.dataset?.id !== focoId) $(`[data-id="${focoId}"]`, lista)?.focus({ preventScroll: true });
}
function rodapeDeFeitos(caixa, mostra, daqui) {
  const hoje = estado.hoje.concluidos ?? 0, ok = daqui.filter((p) => p.status === 'entregue').length, chaveDe = mostra ? `${ok}/${hoje}/${daqui.length}` : ''; caixa.hidden = !mostra; if (caixa.dataset.de === chaveDe) return; caixa.dataset.de = chaveDe; if (!mostra) return caixa.replaceChildren();
  caixa.replaceChildren(el('p', { class: 'nota' }, hoje ? `Aparecem ${ok} de ${plural(hoje, 'concluído', 'concluídos')} hoje. ` : '', el('a', { href: '#historico' }, 'Ver todos no histórico')), ...(daqui.length ? [segurar('Limpar esta lista', async () => { const { tirados } = await chamar('/arquivar', {}); avisar(`${plural(tirados, 'pedido saiu', 'pedidos saíram')} da lista. Continuam no histórico.`); await estado.atualizar(); }, { simbolo: 'caixote', classe: 'calmo' })] : []));
}
const marcar = () => { for (const b of casa?.querySelectorAll('.fila-item') ?? []) { const v = String(Number(b.dataset.id) === Number(noDetalhe?.id)); if (b.getAttribute('aria-current') !== v) b.setAttribute('aria-current', v); } };
// Na tela larga o primeiro pedido da etapa já abre. Em Concluídos não: ali só se consulta.
function abrirPrimeiro() {
  if (!aoLado() || escolher) return; const p = modo() === 'etapa' && etapa === 'feitos' ? null : emOrdem()[0]; if (p) return detalhe(p);
  noDetalhe = null; if (modo() !== 'etapa') return semFicha('certo', 'Nada nesta lista', 'Volte às etapas para ver os outros pedidos.');
  const x = ETAPAS.find((e) => e.id === etapa); if (etapa === 'feitos' && emOrdem().length) semFicha('pedidos', 'Toque em um pedido para rever', ''); else semFicha('certo', x.vazio, etapa === 'novos' ? 'Quando chegar um, ele abre aqui.' : '');
}
const semFicha = (simbolo, titulo, texto, ...a) => $('.aberto', casa)?.replaceChildren(el('div', { class: 'aberto-vazio', role: 'status' }, icone(simbolo), el('strong', {}, titulo), texto ? el('p', {}, texto) : null, a.length ? el('div', { class: 'd-links' }, ...a) : null));
function soltar(texto = 'O pedido que estava aberto não está nesta lista.') { noDetalhe = null; escolher = true; semFicha('pedidos', 'Selecione um pedido', texto); marcar(); }
// Pedido encerrado sai da frente, e nada abre sozinho: um toque a mais não pode cair no pedido seguinte
function terminou(p) {
  noDetalhe = null; if (gaveta.open) gaveta.close(); if (!aoLado()) return; escolher = true; const restam = emOrdem().filter((x) => x.id !== p.id).length;
  semFicha(p.status === 'cancelado' ? 'fechar' : 'certo', `${p.nome}: ${p.status === 'cancelado' ? 'cancelado' : p.tipo === 'entrega' ? 'entregue' : 'retirado'}`, restam ? 'Escolha o próximo na lista.' : 'Nada mais nesta etapa.', el('button', { type: 'button', class: 'botao claro', onclick: () => { irPara('feitos'); abrir(p.id); } }, 'Rever este pedido'));
}
// A ficha nunca fica ativa para um pedido que a lista não mostra: dados e botões saem juntos com ele
function conferirAberto(daqui) {
  if (!aoLado() || !noDetalhe) return; const id = noDetalhe.id, visivel = daqui.find((p) => p.id === id);
  if (visivel) { if (noDetalhe.escondido) detalhe(visivel); return; } if (noDetalhe.escondido) return;
  if (!rascunhos.get(id)?.mexido) return soltar(); noDetalhe.escondido = true; const { codigo } = noDetalhe.p;
  semFicha('alerta', `O pedido ${codigo} saiu desta lista`, 'Você digitou algo nele que ainda não foi enviado.', el('button', { type: 'button', class: 'botao', onclick: () => { const p = estado.pedidos.find((x) => x.id === id); if (p) irPara(lugar(p)); } }, 'Voltar ao pedido'), el('button', { type: 'button', class: 'botao claro', onclick: () => { rascunhos.delete(id); soltar('O que você tinha digitado foi descartado.'); } }, 'Descartar'));
}
export function chegou() { // chamado a cada atualização; devolve se entrou pedido novo
  etapa ??= ETAPAS.find((x) => estado.pedidos.some((p) => lugar(p) === x.id && !encerrado(p)))?.id ?? 'novos';
  const novos = estado.pedidos.some((p) => p.status === 'novo' && chegouAgora(p)), aberto = noDetalhe && estado.pedidos.find((x) => x.id === noDetalhe.id); if (aberto && !noDetalhe.escondido && lugar(noDetalhe.p) === etapa) seguir(aberto); desenhar(); vistos = new Set(estado.pedidos.map((p) => p.id));
  if (noDetalhe) { const p = estado.pedidos.find((x) => x.id === noDetalhe.id); if (noDetalhe.escondido) { if (!p) { rascunhos.delete(noDetalhe.id); soltar(); } } else if (p && p.versao !== noDetalhe.versao) detalhe(p, { mudou: diferenca(noDetalhe.p, p), travar: Boolean(noDetalhe.conflito) || Boolean(rascunhos.get(p.id)?.mexido) }); else if (!p && aoLado()) soltar('O pedido que estava aberto saiu do quadro.'); } else abrirPrimeiro();
  return novos;
}
export const tela = { montar(raiz) { casa = raiz; marcaAntes = null; montar(); const p = noDetalhe && estado.pedidos.find((x) => x.id === noDetalhe.id); escolher = false; if (p && aoLado() && naLista(p)) detalhe(p); else { noDetalhe = null; abrirPrimeiro(); } desenhar(); }, sair() { casa = null; if (!gaveta.open) noDetalhe = null; } };
mesa.addEventListener('change', () => { if (!casa) return; const p = noDetalhe && estado.pedidos.find((x) => x.id === noDetalhe.id); if (naGaveta()) gaveta.close(); if (mesa.matches) { if (p) detalhe(p); else abrirPrimeiro(); } else { noDetalhe = null; $('.aberto', casa).replaceChildren(); } desenhar(); });
// Janela, zoom ou letra maior mudam a largura das abas: a marca branca é medida de novo, sem deslizar
let ajuste = 0; const medirAbas = new ResizeObserver(() => { cancelAnimationFrame(ajuste); ajuste = requestAnimationFrame(() => { if (casa && $('.etapas', casa)) desenharEtapas(modo(), true); }); });
setInterval(() => { if (casa && !document.hidden) desenhar(); }, 30_000);

// ---- Detalhe ----
export function abrir(id) { const p = estado.pedidos.find((x) => x.id === id); if (p) { detalhe(p); noDetalhe.tocado = true; marcar(); } }
function mensagem(p) {
  const link = `${location.origin}/pedido/${p.token}`, oi = `Oi, ${p.nome.split(' ')[0]}! Aqui é da Vital Farma, sobre o pedido ${p.codigo}.`;
  // Quem olha a tela bloqueada do celular não pode descobrir por aqui que há remédio no pedido
  if (p.receita && p.status === 'novo') return 'Olá, aqui é da Vital Farma. Podemos falar sobre seu pedido?';
  return { novo: `${oi} Recebemos e já estamos conferindo.`, aguardando: `${oi} O total ficou em ${reais(p.total)}. Confira e aprove aqui: ${link} (o site pede o final do seu telefone)`, separando: `${oi} Estamos separando. Acompanhe aqui: ${link}`, caminho: `${oi} Saiu para entrega${p.previsao ? `, previsão até ${hora(p.previsao)}` : ''}. Acompanhe aqui: ${link}`, pronto: `${oi} Está pronto para retirar na Estrada Cristiano Kraemer, 71.`, entregue: `${oi} Obrigado pela compra!`, cancelado: `${oi} O pedido foi cancelado.` }[p.status];
}
async function copiar(t, dito) { try { await navigator.clipboard.writeText(t); avisar(dito); } catch { avisar('Não consegui copiar. Abra o link e copie pelo navegador.'); } }
// Comanda para prender na sacola
function imprimir(p) {
  const e = p.endereco, linha = (a, b) => el('p', {}, el('span', {}, a), el('b', {}, b));
  $('#comanda').replaceChildren(el('h1', {}, p.codigo), el('h2', {}, p.tipo === 'entrega' ? 'ENTREGAR' : 'RETIRAR NA LOJA'), el('p', { class: 'grande' }, p.nome), el('p', {}, mostrarTelefone(p.telefone)), e ? el('p', { class: 'grande' }, `${e.rua}, ${e.numero}${e.complemento ? `, ${e.complemento}` : ''}. ${e.bairro}, ${e.cidade}`) : '',
    el('ul', {}, p.itens.filter((i) => !i.falta).map((i) => el('li', {}, `[  ] ${i.qtd} × ${i.nome}`))), p.receita ? el('p', { class: 'grande' }, 'Pedir a receita') : '', p.obs ? el('p', {}, `Recado: ${p.obs}`) : '',
    linha('Total', p.total ?? p.estimado ? reais(p.total ?? p.estimado) : 'A conferir'), linha('Pagamento', p.pagamento ? PAGAMENTO[p.pagamento] : 'A combinar'), p.troco ? linha('Levar de troco', reais(Math.max(0, p.troco - (p.total ?? p.estimado ?? 0)))) : '');
  print();
}
// Uma instrução por vez, em português de balcão
function oQueFazer(p) {
  if (faltaReceita(p)) {
    const c = p.conferencia, r = situacaoReceita(p); if (c?.orientado) return ['Espere a receita do cliente', `${c.orientado.quem} falou com o cliente às ${hora(c.orientado.em)}. Quando ela chegar, o farmacêutico confere de novo.`];
    if (r !== 'esperando') return [r === 'recusada' ? 'Avise o cliente: receita recusada' : 'Peça ao cliente o que falta na receita', ''];
    return estado.conta.crf ? ['Confira a receita', ''] : ['Chame o farmacêutico', 'Ele confere a receita na conta dele. Só depois o pedido avança.'];
  }
  if (p.status === 'novo') return p.estimado == null ? ['Coloque o preço que falta', 'O cliente aprova o total antes de você separar.'] : p.tipo === 'entrega' && (p.taxa ?? p.taxaPrevista) == null ? ['Decida a taxa de entrega', `${p.endereco?.bairro ?? 'O bairro'} não está na sua lista.`] : ['Tem tudo na loja?', 'Se tiver, é só aceitar.'];
  const mudou = `${p.itens.some((i) => i.falta) ? 'Um item ficou em falta. ' : ''}${p.estimado != null && p.estimado + (p.taxaPrevista ?? 0) !== p.total ? `O cliente viu ${reais(p.estimado + (p.taxaPrevista ?? 0))}${p.taxaPrevista === null ? ', sem a taxa de entrega,' : ''} e o total passou para ${reais(p.total)}.` : `O preço foi definido no balcão: ${reais(p.total)}.`}`;
  return { aguardando: ['Espere o cliente aprovar', mudou], separando: p.devolvido ? [`Voltou: ${p.devolvido.motivo.toLowerCase()}`, `${p.devolvido.quem} avisou às ${hora(p.devolvido.em)}. Combine com o cliente antes de mandar de novo.`] : ['Separe os itens', 'Marque cada um ao colocar na sacola.'], caminho: [p.entregador?.nome ? `Está com ${p.entregador.nome}` : 'Está indo até o cliente', 'Esta tela muda sozinha quando a entrega for marcada.'], pronto: [`Confira o código ${p.codigo}`, `O cliente mostra ao buscar.${p.receita ? ' Peça a receita também.' : ''}`], entregue: [p.tipo === 'entrega' ? 'Entregue' : 'Retirado', ''], cancelado: ['Pedido cancelado', ''] }[p.status];
}
const linkDeEntrega = (p) => `${location.origin}/entrega/${p.tokenEntrega}`;
function fatos(p) {
  const e = p.endereco, conta = p.total ?? p.estimado, whats = `https://wa.me/55${p.telefone}?text=${encodeURIComponent(mensagem(p))}`, fato = (t, v, ...a) => el('div', { class: a.length > 1 ? 'dois' : '' }, el('dt', {}, t), el('dd', {}, v), a.some(Boolean) ? el('div', { class: 'd-acoes' }, ...a) : null), fora = (href, i, t) => el('a', { class: 'botao claro', href, ...(href.startsWith('http') ? { target: '_blank', rel: 'noopener' } : {}) }, icone(i), t);
  return el('dl', { class: 'd-fatos' },
    e ? fato('Entregar em', [el('strong', {}, `${e.rua}, ${e.numero}${e.complemento ? `, ${e.complemento}` : ''}`), ` ${e.bairro}, ${e.cidade}`], p.anonimo ? null : fora(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${e.rua}, ${e.numero}, ${e.bairro}, ${e.cidade}`)}`, 'pino', 'Mapa')) : null,
    p.anonimo ? null : fato('Telefone', el('strong', {}, mostrarTelefone(p.telefone)), fora(whats, 'conversa', 'WhatsApp'), fora(`tel:+55${p.telefone}`, 'fone', 'Ligar')),
    fato('Pagamento', [el('strong', {}, p.pagamento ? PAGAMENTO[p.pagamento] : 'A combinar'), p.troco ? ` Troco para ${reais(p.troco)}${conta && p.troco > conta ? `: levar ${reais(p.troco - conta)}` : ''}` : '']),
    p.previsao && ['separando', 'caminho'].includes(p.status) ? fato('Prazo', el('strong', { class: atrasado(p) ? 'ruim' : '' }, atrasado(p) ? `Venceu às ${hora(p.previsao)}` : `Até ${hora(p.previsao)}`)) : null,
    p.tipo === 'entrega' && ['separando', 'caminho'].includes(p.status) ? fato('Entregador', p.entregador?.nome ? el('strong', {}, p.entregador.nome) : estado.entregadores ? 'Quem tem conta já vê esta entrega. Para outra pessoa, mande o link.' : 'Vê endereço, valor e troco. Nunca os produtos.', p.entregador?.nome ? null : el('button', { type: 'button', class: 'botao claro', onclick: () => copiar(linkDeEntrega(p), 'Link do entregador copiado') }, 'Copiar link')) : null);
}
// Itens marcados na separação ficam só neste aparelho, até fechar o navegador
const separados = (id, l) => { try { if (l) sessionStorage.setItem(`vf-sep-${id}`, JSON.stringify(l)); return JSON.parse(sessionStorage.getItem(`vf-sep-${id}`) ?? '[]'); } catch { return l ?? []; } };
function listaDeItens(p, aoMarcar) {
  const marcaveis = p.status === 'separando', ja = marcaveis ? separados(p.id) : [];
  const recolhe = ['caminho', 'entregue', 'cancelado'].includes(p.status);
  return el(recolhe ? 'details' : 'div', { class: recolhe ? 'd-mais' : '' }, recolhe ? el('summary', {}, `Ver ${unidades(p)}`) : el('h3', {}, 'Itens'), el('ul', { class: `d-itens${marcaveis ? ' separar' : ''}` }, p.itens.map((i, n) => { const nome = [el('strong', {}, `${i.qtd} × ${i.nome}`), i.desconto ? el('span', { class: 'selo' }, i.oferta) : null], valor = el('span', {}, i.falta ? 'Em falta' : i.preco ? reais(valorLinha(i)) : 'Sem preço');
    return el('li', { class: `so${i.falta ? ' falta' : ''}` }, marcaveis && !i.falta ? el('label', { class: 'marcar' }, el('input', { type: 'checkbox', checked: ja.includes(n), onchange: (e) => { const l = separados(p.id).filter((x) => x !== n); if (e.target.checked) l.push(n); separados(p.id, l); aoMarcar(); } }), el('span', {}, ...nome.filter(Boolean))) : el('div', {}, nome), valor); }),
  p.taxa ? el('li', { class: 'so' }, 'Entrega', el('span', {}, reais(p.taxa))) : null), marcaveis ? el('button', { type: 'button', class: 'botao claro', onclick: async (x) => { rascunhos.set(p.id, { editando: true }); if (!await agir(p, 'passar', { para: 'novo' }, x.currentTarget)) rascunhos.delete(p.id); } }, 'Faltou algo ou mudou o preço') : null, p.nota ? el('p', { class: 'nota' }, `Seu recado ao cliente: “${p.nota}”`) : null);
}
function maisOpcoes(p) {
  const volta = { aguardando: ['novo', 'Mudar preço ou itens'], caminho: ['separando'], pronto: ['separando'], entregue: [p.tipo === 'entrega' ? 'caminho' : 'pronto'] }[p.status], botao = (i, t, onclick) => el('button', { type: 'button', class: 'botao claro', onclick }, icone(i), t);
  return el('details', { class: 'd-mais' }, el('summary', {}, 'Mais opções'), el('div', { class: 'd-links' },
    volta && p.status !== 'aguardando' ? botao('repetir', `Voltar para “${ETAPA[volta[0]].toLowerCase()}”`, (x) => agir(p, 'passar', { para: volta[0] }, x.currentTarget)) : null,
    p.status !== 'separando' && !p.anonimo ? botao('pedidos', 'Imprimir', () => imprimir(p)) : null, p.tipo === 'entrega' && ['separando', 'caminho'].includes(p.status) ? el('a', { class: 'botao claro', href: linkDeEntrega(p), target: '_blank', rel: 'noopener' }, icone('moto'), 'Ver a tela do entregador') : null, p.anonimo ? null : botao('pedidos', 'Copiar link do cliente', () => copiar(`${location.origin}/pedido/${p.token}`, 'Link do cliente copiado')), p.anonimo ? null : segurar('Trocar link do cliente', () => agir(p, 'link', {}), { simbolo: 'repetir', classe: 'calmo' }), p.anonimo || p.tipo !== 'entrega' || encerrado(p) ? null : segurar('Trocar link do entregador', () => agir(p, 'link', { qual: 'entregador' }), { simbolo: 'repetir', classe: 'calmo' }),
    !encerrado(p) ? segurar('Cancelar pedido', () => agir(p, 'passar', { para: 'cancelado' }), { simbolo: 'fechar' }) : dono() ? botao('lixo', 'Apagar ou excluir', async () => { if (!await excluirPedidos([{ ...p, em: p.atualizado }])) return; noDetalhe = null; if (gaveta.open) gaveta.close(); await estado.atualizar(); }) : null),
  el('ul', { class: 'd-historico' }, p.eventos.map((v) => el('li', {}, el('b', {}, hora(v.em)), `${ETAPA[v.status]}, por ${QUEM[v.quem] ?? v.quem}`))));
}
function detalhe(p, { mudou = null, travar = false } = {}) {
  const cursor = noDetalhe?.id === p.id ? document.activeElement?.dataset?.campo : null, outro = noDetalhe?.id !== p.id; escolher = false;
  noDetalhe = { id: p.id, versao: p.versao, p, mudou, travado: travar, tocado: noDetalhe?.id === p.id && noDetalhe.tocado };
  const corpo = el('div', { class: 'd-corpo' }), pe = el('div', { class: 'd-pe' }), erro = el('p', { class: 'erro', id: 'd-erro', role: 'alert' }), [titulo, texto] = oQueFazer(p), total = (v) => el('p', { class: 'somar' }, 'Total', el('strong', {}, v ? reais(v) : 'Falta preço'));
  const passo = (para, t, c = 'botao') => el('button', { type: 'button', class: c, onclick: para === FINAL ? duasVezes((b) => agir(p, 'passar', { para }, b)) : (x) => agir(p, 'passar', { para }, x.currentTarget) }, t), whats = (t, c = 'botao') => el('a', { class: c, href: `https://wa.me/55${p.telefone}?text=${encodeURIComponent(mensagem(p))}`, target: '_blank', rel: 'noopener' }, icone('conversa'), t);
  const duvida = p.status === 'novo' && duvidas(p).length > 0, confere = !duvida && faltaReceita(p) && Boolean(estado.conta.crf) && situacaoReceita(p) === 'esperando', caixa = duvida ? triagem(p) : confere ? conferencia(p) : null; // quando há uma decisão a tomar, a própria caixa é a instrução
  corpo.append(el('div', { class: 'd-cabeca' }, el('div', {}, el('strong', {}, p.nome), el('p', {}, `${p.codigo}, ${p.origem === 'balcao' ? 'por telefone' : 'pelo site'}, ${ha(p.criado)}`)), el('span', { class: `d-selo t-${p.tipo}` }, icone(TIPO[p.tipo][0]), TIPO[p.tipo][1]), p.status === 'separando' ? el('button', { type: 'button', class: 'botao claro', onclick: () => imprimir(p) }, icone('pedidos'), 'Imprimir') : null),
    caixa ?? el('div', { class: `d-agora${encerrado(p) || ['aguardando', 'caminho', 'pronto'].includes(p.status) ? ' calma' : ''}` }, el('h3', { class: 'd-titulo', tabIndex: -1 }, titulo), texto ? el('p', {}, texto) : null),
    p.obs && !encerrado(p) ? el('p', { class: 'd-recado' }, icone('conversa'), el('span', {}, el('b', {}, 'Recado do cliente: '), p.obs)) : '');
  if (mudou) corpo.prepend(el('div', { class: `mudou${travar ? ' trava' : ''}`, role: 'status' }, el('h3', {}, icone('alerta'), 'Este pedido mudou enquanto estava aberto'), el('ul', {}, mudou.map((x) => el('li', {}, x))), travar ? el('button', { type: 'button', class: 'botao', onclick: () => detalhe(p) }, 'Li a mudança, continuar') : null));
  if (faltaReceita(p)) {
    const c = p.conferencia; if (!confere) corpo.append(conferencia(p)); corpo.append(listaDeItens(p), fatos(p)); pe.append(total(totalAgora(p)), erro);
    if (c && !c.orientado) pe.append(el('div', { class: 'd-dois' }, whats('Falar com o cliente', 'botao claro'), el('button', { type: 'button', class: 'botao', onclick: (e) => agir(p, 'orientado', {}, e.currentTarget) }, 'Já orientei o cliente'))); else if (!estado.conta.crf) pe.append(whats('Falar com o cliente'));
  } else if (p.status === 'novo') { formularioDePreco(p, corpo, pe, erro, caixa); corpo.append(fatos(p)); }
  else {
    const prox = PROXIMO[p.status]?.(p), b = p.status === 'aguardando' ? whats('Lembrar o cliente') : prox ? passo(...prox) : null, diz = el('p', { class: 'nota', role: 'status' });
    const conta = () => { const n = p.itens.filter((i) => !i.falta).length - separados(p.id).length; diz.textContent = n > 0 ? `${n === 1 ? 'Falta marcar 1 item' : `Falta marcar ${n} itens`}.` : 'Tudo na sacola.'; b.classList.toggle('claro', n > 0); };
    const c = p.conferencia, visto = c?.resultado === 'conferida' ? el('p', { class: 'd-visto' }, icone('receita'), `Receita conferida por ${c.quem} (${c.crf}), às ${hora(c.em)}`) : null;
    corpo.append(...(p.status === 'caminho' ? [fatos(p), listaDeItens(p)] : [listaDeItens(p, conta), fatos(p)]), visto ?? '');
    pe.append(total(p.total)); if (p.status === 'separando') { pe.append(diz); conta(); } pe.append(erro); if (b) pe.append(b); if (p.status === 'aguardando') pe.append(el('div', { class: 'd-dois' }, passo('separando', 'Aprovou por telefone', 'botao claro'), passo('novo', 'Mudar preço ou itens', 'botao claro')));
  }
  corpo.append(maisOpcoes(p)); if (travar) { pe.inert = true; pe.classList.add('travado'); for (const x of corpo.children) if (!x.classList.contains('mudou')) x.inert = true; }
  if (aoLado()) { const meu = noDetalhe; if (naGaveta()) gaveta.close(); noDetalhe = meu; $('.aberto', casa).replaceChildren(corpo, pe); marcar(); if (outro && !calmo.matches) corpo.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: SUAVE }); } else abrirGaveta(`Pedido ${p.codigo}`, [corpo, pe], () => { noDetalhe = null; marcar(); });
  if (travar) $('.mudou button', corpo)?.focus({ preventScroll: true }); else if (cursor) $(`[data-campo="${cursor}"]`, corpo)?.focus({ preventScroll: true });
}

// Receita: só a conta com CRF decide. Fica gravado quem, quando e para qual versão do pedido.
function conferencia(p) {
  const c = p.conferencia, st = situacaoReceita(p), caixa = el('div', { class: `conferencia ${st}` }, el('h3', { class: 'd-titulo', tabIndex: -1 }, icone('receita'), st === 'esperando' && estado.conta.crf ? 'Confira a receita' : RECEITA[st]));
  // Quem decide vê primeiro sobre o que está decidindo: nome, dose, forma e quantidade
  const marcados = p.itens.filter((i) => i.receita && !i.falta), alvo = marcados.length ? marcados : p.itens.filter((i) => !i.falta);
  caixa.append(el('p', {}, `${alvo.length === 1 ? 'Vale para este item' : `Vale para estes ${alvo.length} itens`}, nesta quantidade:`), el('ul', { class: 'receita-itens' }, alvo.map((i) => { const [nome, ...resto] = i.nome.split(', '); return el('li', {}, el('strong', {}, nome), el('span', {}, [i.slug ? resto.join(', ') : 'escrito pelo cliente, confira dose e forma', plural(i.qtd, 'unidade', 'unidades')].filter(Boolean).join(' · '))); })));
  if (c) { caixa.append(el('p', {}, `${c.resultado === 'conferida' ? 'Conferida' : c.resultado === 'pendente' ? 'Deixada pendente' : 'Recusada'} por ${c.quem} (${c.crf}), às ${hora(c.em)}.${c.nota ? ` Motivo: “${c.nota}”` : ''}`)); if (c.orientado) caixa.append(el('p', {}, `Cliente orientado por ${c.orientado.quem}, às ${hora(c.orientado.em)}.`)); }
  if (p.status !== 'novo') return caixa;
  if (!estado.conta.crf) { return caixa; }
  if (st === 'conferida') return caixa;
  const r = rascunhos.get(p.id), nota = el('input', { class: 'entrada', id: 'd-receita', maxLength: 200, 'data-campo': 'motivo', value: r?.motivo ?? '', oninput: () => rascunhos.set(p.id, { ...rascunhos.get(p.id), motivo: nota.value, mexido: true }) });
  const dizer = (resultado) => async (e) => { const b = e.currentTarget; if (resultado !== 'conferida' && nota.value.trim().length < 3) { nota.setAttribute('aria-invalid', 'true'); nota.focus(); const x = $('#d-erro'); if (x) x.textContent = 'Escreva o motivo: a equipe e o cliente precisam saber o que falta.'; return; } if (await agir(p, 'receita', { resultado, nota: nota.value }, b)) rascunhos.delete(p.id); };
  caixa.append(el('div', { class: 'campo' }, el('label', { htmlFor: 'd-receita' }, 'Motivo, se ficar pendente ou for recusada'), nota, el('p', { class: 'nota' }, 'O cliente lê este motivo no link dele. O entregador não vê.')), el('div', { class: 'd-links' }, el('button', { type: 'button', class: 'botao', onclick: dizer('conferida') }, 'Receita conferida'), el('button', { type: 'button', class: 'botao claro', onclick: dizer('pendente') }, 'Deixar pendente'), el('button', { type: 'button', class: 'botao claro', onclick: dizer('recusada') }, 'Recusar')));
  return caixa;
}
// Uma pergunta para cada item escrito: a resposta de um não vale para o outro
const perguntaReceita = (nome, resposta, dizer, id, curta) => el('div', { class: 'pede' }, el('span', { id, 'aria-label': `${nome}: pede receita?` }, curta ? 'Pede receita?' : `“${nome}”`), el('div', { class: 'pede-botoes', role: 'group', 'aria-labelledby': id }, el('button', { type: 'button', class: 'botao claro', 'aria-pressed': String(resposta === false), onclick: (e) => dizer(false, e.currentTarget) }, 'Não pede receita'), el('button', { type: 'button', class: 'botao claro', 'aria-pressed': String(resposta === true), onclick: (e) => dizer(true, e.currentTarget) }, 'Pede receita')));
function triagem(p) {
  const l = p.itens.map((i, n) => ({ ...i, n })).filter((i) => !i.slug && !i.falta && !i.auto), sem = duvidas(p).length;
  return el('div', { class: 'conferencia', 'data-campo': 'triagem', tabIndex: -1 }, el('h3', { class: 'd-titulo', tabIndex: -1 }, icone('receita'), l.length === 1 ? 'Este item pede receita?' : 'Estes itens pedem receita?'), el('p', {}, sem ? 'O cliente escreveu à mão. Na dúvida, pergunte ao farmacêutico.' : `Respondido por ${p.triagem?.quem ?? 'quem criou o pedido'}. Dá para mudar.`), l.map((i) => perguntaReceita(i.nome, typeof i.receita === 'boolean' ? i.receita : p.triagem && !p.itens.some((x) => typeof x.receita === 'boolean') ? p.triagem.receita : undefined, (receita, b) => agir(p, 'triagem', { receita, item: i.n }, b), `pede-${i.n}`)));
}
function formularioDePreco(p, corpo, pe, erro, caixa) {
  const falta = duvidas(p).length ? 'Falta dizer se o item pede receita.' : p.receita && situacaoReceita(p) !== 'conferida' ? 'Falta o farmacêutico conferir a receita.' : '', r = rascunhos.get(p.id) ?? {}, entrega = p.tipo === 'entrega', aberta = entrega && p.taxaPrevista == null; // aberta: o bairro não está na lista, alguém decide a taxa
  const linhas = p.itens.map((i, n) => { const preco = el('input', { class: 'entrada', inputMode: 'decimal', value: r.precos?.[n] ?? (i.preco ? dinheiro(i.preco) : ''), placeholder: '0,00', 'aria-label': `Preço de cada ${i.nome}`, 'data-campo': `preco-${n}`, oninput: mexer }), falta = el('input', { type: 'checkbox', checked: r.faltas?.[n] ?? Boolean(i.falta), onchange: mexer }), selo = i.desconto ? el('span', { class: 'selo' }, i.oferta) : null, sem = el('span', { class: 'sem-preco', hidden: true }, 'Sem preço'); const liso = el('span', { class: 'preco-liso' }, i.falta ? 'Em falta' : i.preco ? reais(valorLinha(i)) : ''); const marca = el('label', { class: 'marcar' }, falta, 'Em falta'); return { i, preco, falta, selo, sem, liso, marca, li: el('li', {}, el('div', {}, el('strong', {}, `${i.qtd} × ${i.nome}`), selo, sem), liso, preco, marca) }; });
  const taxa = el('input', { class: 'entrada', id: 'd-taxa', inputMode: 'decimal', placeholder: '0,00', value: r.taxa ?? ((p.taxa ?? p.taxaPrevista) != null ? dinheiro(p.taxa ?? p.taxaPrevista) : ''), 'data-campo': 'taxa', oninput: mexer }), nota = el('input', { class: 'entrada', id: 'd-nota', maxLength: 300, value: r.nota ?? '', oninput: mexer }), total = el('strong', {}), soma = el('span', {}), rotulo = el('span', { class: 'nota', role: 'status' }), enviar = el('button', { type: 'button', class: 'botao', onclick: mandar });
  let modo = r.modo ?? (aberta && p.taxa != null ? (p.taxa ? 'informar' : 'sem') : ''); // pedido que voltou da separação lembra a taxa já decidida
  const caixaTaxa = el('div', { class: 'campo' }, el('label', { htmlFor: 'd-taxa' }, aberta ? 'Valor da taxa' : 'Taxa de entrega'), taxa, aberta ? null : el('p', { class: 'nota' }, `O cliente viu ${p.taxaPrevista ? reais(p.taxaPrevista) : 'entrega sem taxa'}.`));
  const valorTaxa = () => (!entrega ? 0 : aberta ? (modo === 'sem' ? 0 : modo === 'informar' ? lerReais(taxa.value) : null) : lerReais(taxa.value));
  const min = [...new Set([20, 30, 45, 60, 90, minutosPadrao()])].sort((a, b) => a - b).map((m) => el('label', {}, el('input', { type: 'radio', name: 'min', value: String(m), checked: m === (r.min ?? minutosPadrao()), onchange: mexer }), el('span', {}, `${m} min`)));
  function mexer() { rascunhos.set(p.id, { ...rascunhos.get(p.id), mexido: true, precos: linhas.map((l) => l.preco.value), faltas: linhas.map((l) => l.falta.checked), taxa: taxa.value, modo, nota: nota.value, min: Number($('input[name=min]:checked', corpo)?.value) || undefined }); somar(); }
  function somar() {
    const x = valorTaxa(); let sem = 0, t = x ?? 0, igual = p.estimado != null && p.taxaPrevista !== null && x === (p.taxaPrevista ?? 0);
    for (const l of linhas) { const f = l.falta.checked, v = lerReais(l.preco.value), vale = v === l.i.preco; l.li.classList.toggle('falta', f); l.preco.disabled = f; if (l.selo) l.selo.hidden = f || !vale; l.sem.hidden = f || Boolean(v); if (!f && !v) sem++; if (!f) t += (v ?? 0) * l.i.qtd - (vale ? l.i.desconto ?? 0 : 0); if (f || !vale) igual = false; }
    const semTaxa = entrega && x === null, trava = falta || (sem ? `${plural(sem, 'item sem preço', 'itens sem preço')}.` : semTaxa ? (aberta && !modo ? 'Falta decidir a taxa de entrega.' : 'Escreva o valor da taxa de entrega.') : linhas.every((l) => l.falta.checked) ? 'Todos os itens estão em falta. Fale com o cliente.' : '');
    soma.textContent = sem || semTaxa ? 'Soma até agora' : 'Total'; total.textContent = reais(t); enviar.textContent = igual ? 'Aceitar e separar' : 'Enviar para o cliente aprovar'; enviar.disabled = Boolean(trava); rotulo.textContent = trava || (igual ? '' : aberta && p.estimado != null && !linhas.some((l) => l.falta.checked || lerReais(l.preco.value) !== l.i.preco) ? 'O cliente aprova a taxa pelo link antes de você separar.' : 'O total mudou: o cliente aprova pelo link antes.');
  }
  async function mandar() { erro.textContent = ''; const m = Number($('input[name=min]:checked', corpo).value); guarda('vf-minutos', String(m)); await agir(p, 'orcamento', { itens: linhas.map((l) => l.falta.checked ? { falta: true } : { preco: lerReais(l.preco.value) ?? 0 }), taxa: valorTaxa(), minutos: m, nota: nota.value }, enviar); }
  // Fechada, a lista mostra nome e valor. Aberta, deixa mudar preço, falta, taxa e recado só deste pedido.
  let editando = Boolean(r.editando); const respondida = !caixa && p.itens.some((i) => !i.slug && !i.falta && !i.auto) ? triagem(p) : null, caixaNota = el('div', { class: 'campo' }, el('label', { htmlFor: 'd-nota' }, 'Recado para o cliente (opcional)'), nota), dica = el('p', { class: 'nota' }, 'Vale só para este pedido. Para a loja toda, use Produtos.');
  const mudar = el('button', { type: 'button', class: 'botao claro d-mudar', onclick: () => { editando = true; rascunhos.set(p.id, { ...rascunhos.get(p.id), editando }); aplicar(); linhas[0].preco.focus(); } }, 'Faltou algo ou mudou o preço'), desfazer = el('button', { type: 'button', class: 'elo', onclick: () => { rascunhos.delete(p.id); detalhe(p); } }, 'Desfazer mudanças');
  function aplicar() { for (const l of linhas) { const aberto = editando || (!l.i.preco && !l.i.falta); l.preco.hidden = !aberto; l.liso.hidden = aberto; l.marca.hidden = !editando; l.li.classList.toggle('so', !editando); } caixaTaxa.hidden = aberta ? modo !== 'informar' : !editando; caixaNota.hidden = !editando; dica.hidden = !editando; if (respondida) respondida.hidden = !editando; mudar.hidden = editando; desfazer.hidden = !editando; }
  corpo.append(el('div', {}, el('h3', {}, 'Itens'), dica, el('ul', { class: 'd-itens' }, linhas.map((l) => l.li)), mudar, desfazer)); if (respondida) corpo.append(respondida); if (p.conferencia?.resultado === 'conferida') corpo.append(el('p', { class: 'd-visto' }, icone('receita'), `Receita conferida por ${p.conferencia.quem} (${p.conferencia.crf}), às ${hora(p.conferencia.em)}`));
  corpo.append(el('div', {}, el('h3', {}, entrega ? 'Chega em até' : 'Fica pronto em até'), el('div', { class: 'minutos' }, min)),
    entrega ? el('div', { class: 'd-taxa' }, aberta ? el('fieldset', { class: 'segmentos' }, el('legend', { class: 'rotulo' }, `Taxa para ${p.endereco?.bairro ?? 'este bairro'}, que não está na sua lista`), [['sem', 'Sem taxa'], ['informar', 'Informar taxa']].map(([v, x], n) => el('label', {}, el('input', { type: 'radio', name: 'modo-taxa', value: v, checked: modo === v, ...(n ? {} : { 'data-campo': 'taxa' }), onchange: () => { modo = v; aplicar(); mexer(); if (v === 'informar') taxa.focus(); } }), el('span', {}, x)))) : null, caixaTaxa, aberta && dono() ? el('p', { class: 'nota' }, 'Cadastre os bairros em Loja e entrega para não decidir isto a cada pedido.') : null) : '',
    caixaNota);
  pe.append(el('p', { class: 'somar' }, soma, total), rotulo, erro, enviar); aplicar(); somar();
}

const irParaPedido = (p) => { q = ''; foco = ''; etapa = lugar(p); if (casa) $('.p-procura input', casa).value = ''; detalhe(p); desenhar(); };
// ---- Pedido por telefone ----
export async function lancar() {
  if (!aoLado()) noDetalhe = null; produtos = (await pedir('/api/loja').catch(() => ({ produtos: [] }))).produtos;
  const antes = telefone; let itens = antes?.itens ?? [], enviado = false; const lista = el('ul', { class: 'd-itens' }), achados = el('div', { class: 'achados' }), erro = el('p', { class: 'erro', role: 'alert' }), busca = el('input', { class: 'entrada', id: 'l-q', autocomplete: 'off', placeholder: 'Nome do produto', oninput: ver });
  const por = (i) => { const j = itens.find((x) => (i.slug ? x.slug === i.slug : x.nome === i.nome)); if (j) j.qtd = Math.min(50, j.qtd + 1); else itens.push({ ...i, qtd: 1 }); guardar(); busca.value = ''; ver(); mostrar(); busca.focus(); };
  function ver() { const q = busca.value.trim(); achados.replaceChildren(...(q.length < 2 ? [] : [...procurar(produtos.filter((p) => p.disponivel), q).slice(0, 5).map((p) => el('button', { type: 'button', onclick: () => por({ slug: p.slug, p, titulo: `${p.nome}, ${p.detalhe}` }) }, `${p.nome}, ${p.detalhe}`, el('b', {}, reais(p.preco)))), el('button', { type: 'button', onclick: () => por({ nome: q, titulo: q }) }, `Pôr “${q}” sem preço`)])); }
  function mostrar() { lista.replaceChildren(...itens.map((i) => el('li', { class: 'so' }, el('div', {}, el('strong', {}, i.titulo), i.p ? null : el('span', { class: 'sem-preco' }, 'Sem preço')), el('div', { class: 'qtd' }, el('button', { type: 'button', 'aria-label': `Menos um ${i.titulo}`, onclick: () => { if (!--i.qtd) itens = itens.filter((x) => x !== i); mostrar(); } }, '−'), el('output', {}, String(i.qtd)), el('button', { type: 'button', 'aria-label': `Mais um ${i.titulo}`, onclick: () => { i.qtd = Math.min(50, i.qtd + 1); mostrar(); } }, '+')), i.p ? null : perguntaReceita(i.titulo, i.receita, (sim) => { i.receita = sim; mostrar(); }, `l-pede-${itens.indexOf(i)}`, true)))); contas(); guardar(); }
  const conta = el('p', { class: 'somar' }), diz = el('p', { class: 'nota', role: 'status' });
  function contas() { const v = (n) => f?.elements[n]?.value ?? '', area = v('tipo') === 'retirada' ? { taxa: 0, texto: 'Retirada na loja, sem taxa.' } : v('bairro').trim().length > 1 ? situarBairro(estado.bairros, v('bairro').trim()) : { taxa: null, texto: '' }, sem = itens.filter((i) => !i.p).length, prod = itens.reduce((s, i) => s + (i.p ? totalDe(i.p.preco, i.qtd, i.p.desconto) : 0), 0); conta.replaceChildren(sem || area.taxa === null ? 'Total até agora' : 'Total', el('strong', {}, reais(prod + (area.taxa ?? 0)))); diz.textContent = [sem ? `${plural(sem, 'item sem preço', 'itens sem preço')}: você coloca o preço depois de criar.` : '', area.texto, itens.some((i) => i.p?.receita || i.receita) ? 'Há receita: o farmacêutico confere antes.' : ''].filter(Boolean).join(' '); }
  // Rascunho: fica só na memória desta aba, some ao criar, ao descartar e ao sair da conta
  const CAMPOS = ['nome', 'telefone', 'rua', 'numero', 'bairro', 'cidade', 'complemento', 'obs', 'troco', 'tipo', 'pagamento'], algo = () => Boolean(itens.length || busca.value.trim() || ['nome', 'telefone', 'rua', 'numero', 'bairro', 'complemento', 'obs'].some((c) => f?.elements[c].value.trim()));
  function guardar() { if (!f || enviado) return; telefone = algo() ? { itens, em: telefone?.em ?? agora(), campos: Object.fromEntries(CAMPOS.map((c) => [c, f.elements[c].value])) } : null; }
  const campo = (id, t, c = '', p = {}) => el('div', { class: `campo ${c}` }, el('label', { htmlFor: `l-${id}` }, t), el('input', { class: 'entrada', id: `l-${id}`, name: id, autocomplete: 'off', maxLength: 120, ...p }));
  const escolha = (nome, v, t, m, i) => el('label', { class: 'escolha' }, el('input', { type: 'radio', name: nome, value: v, checked: m }), el('span', {}, i ? icone(i) : null, t));
  const fim = el('div', { class: 'campos' }, campo('rua', 'Rua', 'm4'), campo('numero', 'Número', 'm2', { maxLength: 12 }), campo('bairro', 'Bairro', 'm3 n'), campo('cidade', 'Cidade', 'm3 n', { value: 'Porto Alegre', maxLength: 60 }), campo('complemento', 'Complemento', 'm6'));
  const troco = campo('troco', 'Troco para quanto? (opcional)', '', { inputMode: 'decimal', placeholder: '100,00', maxLength: 12 }); troco.hidden = true; let f = null;
  const b = el('button', { class: 'botao', id: 'l-enviar' }, 'Criar pedido'); b.setAttribute('form', 'l-form');
  f = el('form', { class: 'd-corpo', noValidate: true, id: 'l-form', oninput: () => { contas(); guardar(); }, onchange: () => { arrumar(); contas(); guardar(); }, onsubmit: async (x) => { x.preventDefault(); erro.textContent = ''; const duvida = itens.find((i) => !i.p && typeof i.receita !== 'boolean'); if (duvida) { erro.textContent = `Responda se “${duvida.titulo}” pede receita.`; $(`#l-pede-${itens.indexOf(duvida)}`, lista)?.closest('.pede').querySelector('button').focus(); return; } const v = (n) => f.elements[n].value; b.disabled = true; try { const p = await chamar('/pedidos', { itens: itens.map(({ slug, nome, qtd, receita }) => (slug ? { slug, qtd } : { nome, qtd, receita })) , nome: v('nome'), telefone: v('telefone'), tipo: v('tipo'), endereco: { rua: v('rua'), numero: v('numero'), bairro: v('bairro'), cidade: v('cidade'), complemento: v('complemento') }, pagamento: v('pagamento') || null, troco: v('pagamento') === 'dinheiro' && v('troco') ? lerReais(v('troco')) ?? -1 : null, obs: v('obs') }); enviado = true; telefone = null; vistos?.add(p.id); await estado.atualizar(); if (aoLado()) gaveta.close(); irParaPedido(p); } catch (y) { b.disabled = false; erro.textContent = y.message; (y.campo === 'itens' ? busca : f.elements[y.campo])?.focus?.(); } } },
    el('div', { class: 'campo' }, el('label', { htmlFor: 'l-q' }, 'Itens'), busca, achados, lista), el('div', { class: 'campos' }, campo('nome', 'Nome', 'm3'), campo('telefone', 'Telefone com DDD', 'm3', { type: 'tel' })), el('fieldset', {}, el('legend', { class: 'rotulo' }, 'Como o cliente recebe'), el('div', { class: 'escolhas' }, escolha('tipo', 'entrega', 'Entregar', true, 'moto'), escolha('tipo', 'retirada', 'Retirar na loja', false, 'loja'))), fim, el('fieldset', {}, el('legend', { class: 'rotulo' }, 'Pagamento'), el('div', { class: 'escolhas' }, escolha('pagamento', 'pix', 'Pix'), escolha('pagamento', 'cartao', 'Cartão'), escolha('pagamento', 'dinheiro', 'Dinheiro'))), troco, campo('obs', 'Observação (opcional)'));
  busca.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('button', achados)?.click(); } });
  const arrumar = () => { fim.hidden = f.elements.tipo.value !== 'entrega'; troco.hidden = f.elements.pagamento.value !== 'dinheiro'; };
  if (antes) { for (const c of CAMPOS) if (antes.campos[c]) f.elements[c].value = antes.campos[c]; arrumar(); const aviso = el('p', { class: 'retomado', role: 'status' }, `Rascunho das ${hora(antes.em)} retomado. `, el('button', { type: 'button', class: 'elo', onclick: () => { telefone = null; enviado = true; gaveta.close(); lancar(); } }, 'Começar do zero')); f.prepend(aviso); }
  gaveta.addEventListener('descartado', () => { enviado = true; telefone = null; }, { once: true });
  abrirGaveta('Pedido por telefone', [f, el('div', { class: 'd-pe' }, conta, diz, erro, b)], null, { rascunho: () => !enviado && algo() }); mostrar(); busca.focus();
}
