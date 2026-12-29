import { $, el, pedir, PAGAMENTO } from './util.js';
import { avisar, icone, loja, meus } from './comum.js';
import { foto, reais } from './modelos.js';
import { dataCurta, repetir } from './repetir.js';
export const NOMES = { novo: 'Balcão conferindo', aguardando: 'Falta você aprovar', separando: 'Separando', caminho: 'Saiu para entrega', pronto: 'Pronto para retirar', entregue: 'Concluído', cancelado: 'Cancelado' };
const area = $('#lista');
const vazio = (texto) => el('div', { class: 'vazio' }, el('p', {}, texto), el('a', { class: 'botao', href: '/produtos' }, 'Ver produtos'));
function mini(i, achar) { const p = i.slug ? achar.get(i.slug) : null, m = el('span', { class: 'mini' }); if (p?.foto) m.innerHTML = foto(p, { largura: 72 }); else m.append(icone(p?.receita ? 'receita' : p ? 'remedios' : 'pedidos')); return m; }
function cartaoDe({ token, codigo, em, d }, achar) {
  const itens = d?.itens ?? [], total = d?.total ?? d?.estimado, tirar = el('button', { class: 'elo', type: 'button', 'aria-label': `Tirar o pedido ${codigo} deste aparelho`, onclick: () => { meus.tirar(token); avisar('Tirado só deste aparelho. O pedido não foi cancelado.', 4000); desenhar(); } }, 'Tirar da lista');
  const pode = d && !d.aberto && itens.length;
  return el('li', { class: d?.aberto ? 'andando' : '' },
    el('div', { class: 'mp-topo' }, el('h3', {}, dataCurta(d?.criado ?? em), el('small', {}, `Pedido ${codigo}`)), el('span', { class: `mp-etapa ${d?.status ?? ''}` }, d ? NOMES[d.status] : 'Sem conexão agora')),
    itens.length ? el('ul', { class: 'mp-itens' }, itens.slice(0, 4).map((i) => el('li', {}, mini(i, achar), el('span', {}, el('b', {}, `${i.qtd} × `), i.nome))), itens.length > 4 ? el('li', { class: 'mp-mais' }, `e mais ${itens.length - 4}`) : null) : d ? el('p', {}, 'Abra o pedido e confirme o final do telefone para ver os itens.') : null,
    itens.length ? el('p', { class: 'mp-resumo' }, [d.entregarEm ? `Entrega em ${d.entregarEm}` : 'Retirada na loja', d.pagamento ? PAGAMENTO[d.pagamento] : null].filter(Boolean).join(', '), total ? el('strong', {}, reais(total)) : null) : null,
    el('div', { class: 'mp-acoes' }, pode ? el('button', { class: 'botao', type: 'button', 'aria-label': `Pedir de novo o pedido ${codigo}, de ${dataCurta(d.criado)}`, onclick: (e) => repetir(token, e.currentTarget) }, icone('repetir'), 'Pedir de novo') : null, el('a', { class: `botao${pode ? ' claro' : ''}`, href: `/pedido/${token}` }, d?.aberto ? 'Acompanhar' : 'Ver pedido'), tirar));
}
async function desenhar() {
  const l = meus.ler(); $('#tirar-tudo').hidden = !l.length; if (!l.length) return area.replaceChildren(vazio('Nenhum pedido guardado neste aparelho. Depois do primeiro, você repete daqui com um toque.'));
  const [{ achar }, r] = await Promise.all([loja.catch(() => ({ achar: new Map() })), Promise.all(l.map((p) => pedir(`/api/pedidos/${p.token}`, undefined, { 'X-Acesso': p.acesso ?? '' }).then((d) => ({ ...p, d }), (e) => ({ ...p, sumiu: e.status === 404 }))))]);
  r.filter((p) => p.sumiu).forEach((p) => meus.tirar(p.token)); const vivos = r.filter((p) => !p.sumiu).sort((a, b) => (b.d?.criado ?? b.em) - (a.d?.criado ?? a.em)); if (!vivos.length) return desenhar();
  const grupo = (titulo, lista) => (lista.length ? [el('h2', { class: 'mp-grupo' }, titulo), el('ul', { class: 'lista-pedidos' }, lista.map((p) => cartaoDe(p, achar)))] : []);
  area.replaceChildren(...grupo('Em andamento', vivos.filter((p) => p.d?.aberto)), ...grupo('Pedidos anteriores', vivos.filter((p) => !p.d?.aberto)));
}
$('#tirar-tudo').addEventListener('click', () => { meus.ler().forEach((p) => meus.tirar(p.token)); avisar('Lista apagada deste aparelho. Nenhum pedido foi cancelado.', 4000); desenhar(); });
desenhar();
