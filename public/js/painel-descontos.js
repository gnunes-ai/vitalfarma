import { $, $$, el, lerReais } from './util.js';
import { avisar, icone, procurar } from './comum.js';
import { cartao, reais } from './modelos.js';
import { rotulo, totalDe } from './precos.js';
import { abrirGaveta, agora, campo, chamar, dinheiro, gaveta, mostrarErro, plural, segurar, tentar, vazio } from './painel-central.js';
import { carregar } from './painel-produtos.js';

let casa = null, lista = [], produtos = [], corredores = [];
const dia = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' }), iso = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(ms), comeco = (v) => Date.parse(`${v}T00:00:00-03:00`);
const SITUACAO = { valendo: 'Valendo no site', agendado: 'Agendado', pausado: 'Pausado', encerrado: 'Encerrado' };
const TIPOS = [['leve', 'Leve 3, pague 2', 'Vale para unidades do mesmo produto'], ['pacote', 'Leve 3 por R$ 25', 'Preço fechado por quantidade'], ['porcento', '10% de desconto', 'Porcentagem, com ou sem quantidade mínima'], ['preco', 'De R$ 20 por R$ 15', 'Preço promocional de um produto']];
async function buscar() { const [d, p] = await Promise.all([chamar('/descontos'), carregar()]); lista = d.descontos; ({ produtos, corredores } = p); return lista; }
export const tela = {
  async montar(raiz) { casa = raiz; await buscar(); desenhar(); }, sair() { casa = null; },
  async aoMudarLoja() { if (casa) { await buscar(); desenhar(); } }
};
function desenhar() {
  if (!casa) return; if ($('.segurando', casa)) { setTimeout(desenhar, 400); return; }
  const nomes = new Map(produtos.map((p) => [p.slug, p]));
  casa.replaceChildren(el('div', { class: 'p-barra' }, el('p', { class: 'p-dica' }, 'O desconto aparece no produto, na sacola e no pedido. O sistema faz a conta sozinho.'), el('button', { type: 'button', class: 'botao', onclick: () => editar() }, icone('mais'), 'Criar desconto')),
    lista.length ? el('ul', { class: 'p-descontos' }, lista.map((d) => { const ps = d.produtos.map((s) => nomes.get(s)).filter(Boolean); return el('li', { class: d.situacao },
      el('div', { class: 'desc-topo' }, el('strong', {}, d.nome), el('span', { class: `situacao ${d.situacao}` }, SITUACAO[d.situacao])),
      el('div', { class: 'desc-fotos' }, ps.slice(0, 5).map((p) => p.foto ? el('img', { src: p.foto, alt: '', loading: 'lazy', width: 48, height: 48 }) : null), ps.length > 5 ? el('span', {}, `+${ps.length - 5}`) : null),
      el('p', {}, ps.length ? `${ps.slice(0, 2).map((p) => p.nome).join(', ')}${ps.length > 2 ? ` e mais ${ps.length - 2}` : ''}` : 'Sem produtos'), el('p', { class: 'nota' }, d.situacao === 'agendado' ? `Começa em ${dia.format(d.inicio)}` : d.fim ? `${d.situacao === 'encerrado' ? 'Terminou' : 'Vale até'} ${dia.format(d.fim - 1)}` : 'Sem data para acabar'),
      el('div', { class: 'desc-acoes' }, d.situacao !== 'encerrado' ? el('button', { type: 'button', class: 'botao claro', onclick: () => tentar(async () => { await chamar(`/descontos/${d.id}/ligar`, { ativo: !d.ativo }); avisar(d.ativo ? 'Desconto pausado no site' : 'Desconto ligado no site'); await buscar(); desenhar(); }) }, icone(d.ativo ? 'pausa' : 'tocar'), d.ativo ? 'Pausar' : 'Ligar') : null, el('button', { type: 'button', class: 'botao claro', onclick: () => editar(d) }, icone('editar'), 'Editar'), segurar('Excluir', async () => { await chamar(`/descontos/${d.id}/excluir`, {}); avisar('Desconto excluído'); await buscar(); setTimeout(desenhar); }))); })) : vazio('Nenhum desconto criado. Que tal começar com um “leve 3, pague 2” em sabonete ou creme dental?', el('button', { type: 'button', class: 'botao', onclick: () => editar() }, 'Criar o primeiro')));
}
export function editar(d) {
  let tipo = d?.tipo ?? 'leve', busca = '', corredor = ''; const marcados = new Set(d?.produtos ?? []), erro = el('p', { class: 'erro', role: 'alert' }), b = el('button', { class: 'botao' }, d ? 'Salvar e atualizar o site' : 'Pôr no site'), previa = el('div', { class: 'previa larga', inert: true }), numeros = el('div', { class: 'campos' }), escolher = el('ul', { class: 'escolher' }), conta = el('b', {}); b.setAttribute('form', 'f-desconto');
  const valores = { leve: d?.leve ?? 3, pague: d?.pague ?? 2, minimo: d?.minimo ?? 1, porcento: d?.porcento ?? 10, valor: d?.valor ? dinheiro(d.valor) : '' };
  const n = (id, r, c, p = {}) => campo(id, r, { type: 'number', inputMode: 'numeric', value: valores[id], min: 1, max: 20, ...p }, { classe: c }), dinheiros = (r, c) => campo('valor', r, { value: valores.valor, inputMode: 'decimal', placeholder: '0,00' }, { classe: c });
  const CAMPOS = { leve: () => [n('leve', 'O cliente leva', 'm3', { min: 2, max: 12 }), n('pague', 'E paga', 'm3', { max: 11 })], pacote: () => [n('leve', 'O cliente leva', 'm3', { min: 2, max: 12 }), dinheiros('Por este total (R$)', 'm3')], porcento: () => [n('porcento', 'Desconto em %', 'm3', { max: 90 }), n('minimo', 'A partir de quantas unidades', 'm3')], preco: () => [dinheiros('Preço com desconto (R$)', 'm6')] };
  const f = el('form', { class: 'd-corpo', id: 'f-desconto', noValidate: true, oninput: (e) => { if (e.target.name in valores) valores[e.target.name] = e.target.value; ver(); }, onsubmit: mandar },
    el('fieldset', {}, el('legend', { class: 'rotulo' }, 'Tipo'), el('div', { class: 'tipos' }, TIPOS.map(([k, t, s]) => el('label', {}, el('input', { type: 'radio', name: 'tipo', value: k, checked: k === tipo, onchange: () => { tipo = k; numeros.replaceChildren(...CAMPOS[k]()); listar(); ver(); } }), el('span', {}, el('strong', {}, t), el('small', {}, s)))))), numeros,
    el('div', { class: 'campo' }, el('span', { class: 'rotulo' }, 'Em quais produtos ', conta), el('div', { class: 'p-duplo' }, el('input', { class: 'entrada', type: 'search', placeholder: 'Buscar produto', 'aria-label': 'Buscar produto', oninput: (e) => { busca = e.target.value; listar(); } }), el('select', { class: 'entrada', 'aria-label': 'Corredor', onchange: (e) => { corredor = e.target.value; listar(); } }, el('option', { value: '' }, 'Todos os corredores'), corredores.map((c) => el('option', { value: c.id }, c.nome)))), escolher, el('p', { class: 'nota' }, 'Remédio com receita não entra em promoção, por regra da Anvisa. Nos outros remédios, confirme a campanha com o farmacêutico.')),
    el('div', { class: 'campos' }, campo('inicio', 'Começa em (opcional)', { type: 'date', value: d?.inicio ? iso(d.inicio) : '' }, { classe: 'm3' }), campo('fim', 'Vale até o fim do dia (opcional)', { type: 'date', value: d?.fim ? iso(d.fim - 1) : '', min: iso(agora()) }, { classe: 'm3' })), previa);
  const inteiro = (v) => (/^\d+$/.test(String(v)) ? Number(v) : 0);
  function regra() { const r = { tipo }; if (tipo === 'leve' || tipo === 'pacote') r.leve = inteiro(valores.leve); if (tipo === 'leve') r.pague = inteiro(valores.pague); if (tipo === 'porcento') Object.assign(r, { porcento: inteiro(valores.porcento), minimo: inteiro(valores.minimo) }); if (tipo === 'pacote' || tipo === 'preco') r.valor = lerReais(valores.valor) ?? 0; return r; }
  const pronta = (r) => tipo === 'leve' ? r.leve >= 2 && r.pague >= 1 && r.pague < r.leve : tipo === 'pacote' ? r.leve >= 2 && r.valor > 0 : tipo === 'porcento' ? r.porcento >= 1 && r.porcento <= 90 && r.minimo >= 1 : r.valor > 0;
  function listar() {
    const motivo = (p) => p.receita ? 'Exige receita: não pode ter promoção' : !p.publicado ? 'Rascunho: publique antes' : p.descontoId && p.descontoId !== d?.id ? `Já está em “${lista.find((x) => x.id === p.descontoId)?.nome ?? 'outro desconto'}”` : '';
    const base = produtos.filter((p) => (!corredor || p.corredor === corredor)), l = busca.trim() ? procurar(base, busca.trim()) : [...base].sort((a, c) => marcados.has(c.slug) - marcados.has(a.slug) || Boolean(motivo(a)) - Boolean(motivo(c))), livre = (p) => !motivo(p);
    const todos = tipo !== 'preco' && (corredor || busca.trim()) && l.filter(livre).length > 1 ? el('li', {}, el('button', { type: 'button', class: 'elo', onclick: () => { const cheio = l.filter(livre).every((p) => marcados.has(p.slug)); l.filter(livre).forEach((p) => (cheio ? marcados.delete(p.slug) : marcados.add(p.slug))); listar(); ver(); } }, `Marcar ou desmarcar os ${l.filter(livre).length} desta lista`)) : '';
    escolher.replaceChildren(todos, ...l.map((p) => el('li', { class: livre(p) ? '' : 'preso' }, el('label', { class: 'marcar' }, el('input', { type: tipo === 'preco' ? 'radio' : 'checkbox', name: 'produtos', checked: marcados.has(p.slug), disabled: !livre(p), onchange: (e) => { if (tipo === 'preco') marcados.clear(); if (e.target.checked) marcados.add(p.slug); else marcados.delete(p.slug); ver(); } }), el('span', {}, `${p.nome}, ${p.detalhe}`, livre(p) ? null : el('small', {}, motivo(p))), el('b', {}, reais(p.preco))))));
  }
  function periodo() { const i = f.elements.inicio.value, z = f.elements.fim.value, x = (v) => dia.format(comeco(v)); return `${i && comeco(i) > agora() ? `Começa em ${x(i)}, à meia-noite` : 'Começa assim que você salvar'} e ${z ? `vale até o fim de ${x(z)}` : 'fica até você pausar'}.`; }
  function ver() {
    if (tipo === 'preco' && marcados.size > 1) { const [um] = marcados; marcados.clear(); marcados.add(um); listar(); }
    conta.textContent = marcados.size ? plural(marcados.size, 'escolhido', 'escolhidos') : ''; const r = regra(), p = produtos.find((x) => marcados.has(x.slug)), qtd = r.leve || r.minimo || 1;
    if (!p || !pronta(r)) { previa.replaceChildren(el('p', {}, p ? 'Complete os números para ver como fica.' : 'Escolha um produto para ver como fica no site.')); return; }
    const cheio = p.preco * qtd, sai = totalDe(p.preco, qtd, r); if (sai >= cheio) { previa.replaceChildren(el('p', { class: 'erro' }, `Assim não há desconto: ${plural(qtd, 'unidade custa', 'unidades custam')} ${reais(cheio)} hoje.`)); return; }
    const caixa = el('div', {}); caixa.innerHTML = cartao({ ...p, disponivel: true, desconto: { ...r, fim: null } });
    previa.replaceChildren(el('p', {}, 'No site vai ficar assim'), el('div', { class: 'previa-lado' }, caixa, el('div', {}, el('table', { class: 'simula' }, el('caption', {}, `${rotulo(r)}. Conta com ${p.nome}, ${reais(p.preco)} cada`), el('thead', {}, el('tr', {}, ['Leva', 'Paga', 'Você deixa de receber'].map((x) => el('th', { scope: 'col' }, x)))), el('tbody', {}, [...new Set([1, 2, 3, 4, 6, qtd])].sort((x, y) => x - y).map((k) => { const paga = totalDe(p.preco, k, r), menos = p.preco * k - paga; return el('tr', { class: menos ? 'vale' : '' }, el('th', { scope: 'row' }, String(k)), el('td', {}, menos ? el('s', {}, reais(p.preco * k)) : null, ` ${reais(paga)}`), el('td', {}, menos ? reais(menos) : 'Preço normal')); }))), el('p', { class: 'nota' }, `${periodo()} Não soma com outro desconto: cada produto entra em um por vez.`))));
  }
  async function mandar(e) {
    e.preventDefault(); erro.textContent = ''; $$('[aria-invalid]', f).forEach((i) => i.removeAttribute('aria-invalid')); b.disabled = true; const i = f.elements.inicio.value, fim = f.elements.fim.value;
    try { const r = await chamar(d ? `/descontos/${d.id}` : '/descontos', { ...regra(), inicio: i ? comeco(i) : null, fim: fim ? comeco(fim) + 86_400_000 : null, produtos: [...marcados] }); gaveta.close(); avisar(r.situacao === 'agendado' ? 'Desconto agendado' : `“${r.nome}” já está no site`); await buscar(); desenhar(); } catch (y) { mostrarErro(f, erro, y); } b.disabled = false;
  }
  numeros.replaceChildren(...CAMPOS[tipo]()); listar(); ver(); abrirGaveta(d ? 'Editar desconto' : 'Criar desconto', [f, el('div', { class: 'd-pe' }, erro, b)], null, { rascunho: true });
}
