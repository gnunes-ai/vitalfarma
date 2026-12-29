// Pedir de novo: copia um pedido antigo para a sacola e abre a finalização já preenchida. Nada é enviado sem a pessoa conferir.
import { el, pedir } from './util.js';
import { avisar, icone, loja, meus, sacola } from './comum.js';
import { reais } from './modelos.js';

const CHAVE = 'vf-repetir'; // vive só nesta aba e some ao fechar
export const copia = {
  ler() { try { return JSON.parse(sessionStorage.getItem(CHAVE)); } catch { return null; } },
  guardar(c) { try { sessionStorage.setItem(CHAVE, JSON.stringify(c)); } catch { /* sem armazenamento */ } },
  apagar() { try { sessionStorage.removeItem(CHAVE); } catch { /* sem armazenamento */ } }
};
export const dataCurta = (ms) => new Date(ms).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' });

// Compara o pedido antigo com a loja de hoje: preço novo, item em falta e item que saiu do site
export function preparar(pedido, achar) {
  const itens = [], recados = [];
  for (const i of pedido.itens) {
    const p = i.slug ? achar.get(i.slug) : null;
    if (p && !p.disponivel) { recados.push({ tipo: 'falta', texto: `${p.nome} está em falta hoje e ficou de fora.` }); continue; }
    if (p) { if (i.preco !== null && i.preco !== p.preco) recados.push({ tipo: 'preco', texto: `${p.nome}: era ${reais(i.preco)}, hoje custa ${reais(p.preco)}.` }); itens.push({ slug: p.slug, qtd: i.qtd }); } else {
      if (i.slug) recados.push({ tipo: 'saiu', texto: `${i.nome} saiu do site. Deixei escrito para o balcão procurar.` }); itens.push({ nome: i.nome, qtd: i.qtd });
    }
  }
  return { itens, recados };
}
const mesma = (a, b) => a.length === b.length && a.every((x) => b.some((y) => (x.slug ?? x.nome) === (y.slug ?? y.nome) && x.qtd === y.qtd));
const juntar = (a, b) => { const l = a.map((x) => ({ ...x })); for (const n of b) { const ja = l.find((x) => (n.slug ? x.slug === n.slug : x.nome?.toLowerCase() === n.nome?.toLowerCase())); if (ja) ja.qtd = Math.min(50, ja.qtd + n.qtd); else l.push(n); } return l; };

// A sacola já tem coisas: quem decide o que fazer com elas é a pessoa
function perguntar(quantos) {
  return new Promise((pronto) => {
    let resposta = null; const fim = (r) => { resposta = r; d.close(); };
    const d = el('dialog', { class: 'consulta', 'aria-labelledby': 'junta-t' }, el('div', { class: 'consulta-topo' }, el('h2', { id: 'junta-t' }, 'Sua sacola já tem itens'), el('button', { type: 'button', class: 'redondo', 'aria-label': 'Fechar', onclick: () => fim(null) }, icone('fechar'))),
      el('p', {}, `${quantos === 1 ? 'Há 1 item' : `Há ${quantos} itens`} que você escolheu antes. O que quer fazer?`),
      el('div', { class: 'junta-acoes' }, el('button', { type: 'button', class: 'botao', onclick: () => fim('juntar') }, 'Juntar tudo'), el('button', { type: 'button', class: 'botao claro', onclick: () => fim('trocar') }, 'Só o pedido antigo')));
    d.addEventListener('click', (e) => { if (e.target === d) fim(null); }); d.addEventListener('close', () => { d.remove(); pronto(resposta); }); document.body.append(d); d.showModal();
  });
}
export async function repetir(token, botao) {
  if (botao) botao.disabled = true;
  try {
    const [p, { achar }] = await Promise.all([pedir(`/api/pedidos/${token}/repetir`, undefined, { 'X-Acesso': meus.acesso(token) }), loja]), { itens, recados } = preparar(p, achar), antes = sacola.itens();
    if (!itens.length) { avisar('Tudo deste pedido está em falta hoje. Ligue para o balcão.', 6000); return; }
    let lista = itens; if (antes.length && !mesma(antes, itens)) { const r = await perguntar(antes.length); if (!r) return; if (r === 'juntar') lista = juntar(antes, itens); }
    sacola.mudar(() => lista); copia.guardar({ codigo: p.codigo, criado: p.criado, tipo: p.tipo, pagamento: p.pagamento, dados: p.dados, recados }); location.href = '/finalizar';
  } catch (e) { avisar(e.message, 5000); } finally { if (botao) botao.disabled = false; }
}
