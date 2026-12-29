import { CORREDORES } from './catalogo.mjs';
import { loja } from './loja.mjs';
import { cartao, ficha, foto, lugar, esc } from '../public/js/modelos.js';

export const FAIXA = 'Tele-entrega em Porto Alegre.', HORARIO = 'Ligue para saber o horário de hoje.';
export const icone = (nome) => `<svg class="ic" aria-hidden="true"><use href="/img/icones.svg#${nome}"/></svg>`;

export function criarBlocos(catalogo, ajustes) {
  const destaque = (c) => { const p = catalogo.achar(c.destaque); return p?.foto ? p : catalogo.todos().find((x) => x.corredor === c.id && x.foto) ?? { corredor: c.id }; };
  // O que já está nas ofertas não se repete nos destaques, a não ser que falte produto para encher a prateleira
  const naPrateleira = (l) => { const s = l.filter((p) => !p.desconto); return s.length >= 8 ? s : l; };
  return {
    ic: (nome) => icone(nome),
    navCorredores: () => CORREDORES.map((c) => `<li><a class="c-${c.id}" href="/produtos?corredor=${c.id}"><span class="bola">${icone(c.id)}</span>${esc(c.nome)}</a></li>`).join(''),
    prateleira: () => naPrateleira(catalogo.vitrine()).map((p, n) => lugar(p, p.vitrine, n, p.curto, p.medidas)).join(''),
    ofertas: () => catalogo.todos().filter((p) => p.desconto && p.disponivel).slice(0, 12).map((p) => `<li>${cartao(p)}</li>`).join(''),
    nOfertas: () => { const n = catalogo.todos().filter((p) => p.desconto && p.disponivel).length; return n ? ` (${n})` : ''; },
    semOferta: () => (catalogo.todos().some((p) => p.desconto && p.disponivel) ? '' : 'hidden'),
    faixa: () => esc(ajustes().faixa || FAIXA),
    horario: () => esc(ajustes().horario || HORARIO),
    corredores: () => CORREDORES.map((c) => `<li class="c-${c.id}"><a class="placa" href="/produtos?corredor=${c.id}"><span class="placa-nome">${esc(c.titulo)}</span>${foto(destaque(c))}</a></li>`).join(''),
    // Na demonstração, o que falta aparece como pendente. No ar, só entra o que a farmácia confirmou.
    // Dados que a RDC 44/2009 pede no site: só aparece o que já foi preenchido em loja.mjs
    legal: () => {
      const l = [loja.razaoSocial, loja.cnpj && `CNPJ ${loja.cnpj}`, loja.farmaceutico && `Farmacêutico responsável: ${loja.farmaceutico}`, loja.licenca && `Licença sanitária ${loja.licenca}`, loja.afe && `AFE ${loja.afe}`].filter(Boolean);
      return l.length ? `<p class="largura rodape-legal">${l.map(esc).join('. ')}.</p>` : '';
    },
    produto: (_, { slug }) => {
      const p = catalogo.achar(slug);
      const c = CORREDORES.find((x) => x.id === p.corredor);
      return `<nav class="trilha" aria-label="Você está em"><a href="/produtos?corredor=${c.id}" id="voltar-lista">${icone('esq')}Voltar à lista</a><a href="/produtos?corredor=${c.id}">${esc(c.titulo)}</a></nav>
      <div class="ficha c-${c.id}${p.receita ? ' compacta' : ''}"><div class="ficha-foto">${foto(p, { largura: 640, preguica: false })}</div><div class="ficha-texto" data-ficha="${esc(p.slug)}">${ficha(p)}</div></div>`;
    },
    // Remédio não puxa outro remédio: sem "do mesmo corredor" e sem sugestão de troca
    vizinhos: (_, { slug }) => {
      const p = catalogo.achar(slug); if (p.corredor === 'remedios') return '';
      const l = catalogo.todos().filter((x) => x.corredor === p.corredor && x.slug !== slug && !x.receita).slice(0, 8);
      return l.length ? `<section class="outros" aria-labelledby="t-outros"><h2 id="t-outros">Do mesmo corredor</h2><ul class="trilho">${l.map((x) => `<li>${cartao(x)}</li>`).join('')}</ul></section>` : '';
    }
  };
}
