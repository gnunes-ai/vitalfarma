// Modelos usados pelo servidor (primeira pintura) e pelo navegador (busca e filtros).
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
import { TELEFONE } from './contato.js';
import { cadaSai, minimoDe, naUnidade, porMedida, reais, rotulo, totalDe } from './precos.js';
export { reais };

const SACOLA = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg>';
export const botaoPor = (p, classe = 'por') => p.disponivel
  ? `<button class="${classe}" type="button" data-por="${esc(p.slug)}" aria-label="Adicionar ${esc(p.nome)} à sacola">${SACOLA}<span>Adicionar</span></button>`
  : `<span class="${classe} falta">Em falta</span>`;

// As fotos do catálogo têm uma versão menor em /img/p/320/. O navegador escolhe pela tela. Foto enviada pelo painel vai sozinha.
export const menor = (src, l) => /^\/img\/p\/[\w-]+\.webp$/.test(src) ? ` srcset="${src.replace('/p/', '/p/320/')} 320w, ${src} 640w" sizes="${l === 320 ? '(max-width: 720px) 38vw, 220px' : l === 640 ? '(max-width: 720px) 88vw, 520px' : `${l}px`}"` : '';
export const foto = (p, { largura = 320, altura = largura, preguica = true, tela = largura } = {}) => !p.foto && !p.receita
  ? `<span class="sem-foto" aria-hidden="true"><svg class="ic"><use href="/img/icones.svg#${esc(p.corredor)}"/></svg></span>` : p.receita
  ? '<span class="sem-foto" aria-hidden="true"><svg class="ic" viewBox="0 0 24 24"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7zM14 2v5h6M8 13h8M8 17h5"/></svg></span>'
  : `<img${menor(p.foto, tela)} src="${esc(p.foto)}" alt="" width="${largura}" height="${altura}"${preguica ? ' loading="lazy"' : ''} decoding="async" draggable="false">`;

// ---- Preço e desconto ----
const dia = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'numeric', timeZone: 'America/Sao_Paulo' });
const porcento = (p) => Math.round((1 - cadaSai(p.preco, p.desconto) / p.preco) * 100);
// Selo: fala a regra ("Leve 3, pague 2") ou quanto cai ("-15%")
export const selo = (p) => p.desconto ? `<span class="selo">${esc(naUnidade(p.desconto) ? `-${Math.max(1, porcento(p))}%` : rotulo(p.desconto))}</span>` : '';
export const preco = (p) => !p.desconto ? `<strong class="preco">${reais(p.preco)}</strong>`
  : naUnidade(p.desconto) ? `<span class="preco-caixa"><s><span class="so-leitor">De </span>${reais(p.preco)}</s><strong class="preco oferta"><span class="so-leitor">por </span>${reais(cadaSai(p.preco, p.desconto))}</strong></span>`
    : `<span class="preco-caixa"><strong class="preco">${reais(p.preco)}</strong><small>${minimoDe(p.desconto)} por ${reais(totalDe(p.preco, minimoDe(p.desconto), p.desconto))}<span>${totalDe(p.preco, minimoDe(p.desconto), p.desconto) % minimoDe(p.desconto) ? 'aprox. ' : ''}${reais(cadaSai(p.preco, p.desconto))} cada</span></small></span>`;
export const ate = (d) => d?.fim ? `Até ${dia.format(d.fim - 1)}` : '';

// Mantém palavras com hífen inteiras na mesma linha
const junto = (t) => esc(t).replace(/[^\s<>]+-[^\s<>]+/g, '<span class="junto">$&</span>');
export function cartao(p) {
  return `<article class="cartao c-${esc(p.corredor)}${p.disponivel ? '' : ' esgotado'}" data-cartao="${esc(p.slug)}">
  <a class="cartao-foto" href="/produto/${esc(p.slug)}" tabindex="-1" aria-hidden="true">${foto(p)}</a>${selo(p)}
  <h3><a href="/produto/${esc(p.slug)}">${junto(p.nome)}</a></h3>
  <p class="cartao-detalhe">${esc(p.detalhe)}</p>
  <p class="cartao-receita">${p.receita ? 'Precisa de receita' : p.corredor === 'remedios' && p.ativo ? `<span>${esc(p.ativo)}</span>` : ''}</p>
  <div class="cartao-pe">${preco(p)}${botaoPor(p)}</div>
</article>`;
}

// Um lugar na prateleira da abertura: o produto em pé e a etiqueta de preço na régua.
export function lugar(p, altura, n, curto = p.nome, [l, a] = [320, 320]) {
  return `<li class="lugar c-${esc(p.corredor)}" style="--alt:${altura};--n:${n}">
  <a class="lugar-foto" href="/produto/${esc(p.slug)}" aria-label="${esc(p.nome)}, ${esc(p.detalhe)}" draggable="false">${foto(p, { largura: l, altura: a, tela: Math.round(80 + altura * 130) })}</a>
  <div class="etiqueta" data-etiqueta="${esc(p.slug)}" data-curto="${esc(curto)}">${etiqueta(p, curto)}</div>
</li>`;
}
export const etiqueta = (p, curto) => `<span class="etiqueta-nome">${esc(curto)}</span><span class="etiqueta-volume">${esc(p.detalhe)}</span>${naUnidade(p.desconto) ? `<s>${reais(p.preco)}</s><strong>${reais(cadaSai(p.preco, p.desconto))}</strong>` : `<strong>${reais(p.preco)}</strong>`}${p.desconto && !naUnidade(p.desconto) ? `<span class="etiqueta-selo">${esc(rotulo(p.desconto))}</span>` : ''}${botaoPor(p, 'etiqueta-por')}`;

// Texto e compra da página do produto
export function ficha(p) {
  const d = p.desconto, n = d && !naUnidade(d) ? (d.tipo === 'porcento' ? d.minimo : d.leve) : 0, remedio = p.corredor === 'remedios';
  const medida = porMedida(naUnidade(d) ? cadaSai(p.preco, d) : p.preco, p.detalhe), dado = (t, v) => `<div><dt>${t}</dt><dd${v ? '' : ' class="pendente"'}>${esc(v || 'A confirmar com a farmácia')}</dd></div>`;
  return `<p class="ficha-marca">${esc(p.marca)}</p><h1>${esc(p.nome)}</h1><p class="ficha-detalhe">${esc(p.detalhe)}${p.ativo && !remedio ? `<br>Princípio ativo: ${esc(p.ativo)}` : ''}</p>
      ${d ? `<p class="ficha-selo">${selo(p)}${ate(d) ? `<span>${ate(d)}</span>` : ''}${n ? '<span>Vale para unidades deste mesmo produto.</span>' : ''}</p>` : ''}
      <div class="ficha-preco">${preco(p)}${medida ? `<span class="ficha-medida">${medida}</span>` : ''}</div><p class="nota">Preço fictício desta demonstração.</p>
      ${p.receita ? '<p class="aviso"><strong>Exige receita.</strong> O farmacêutico confere a receita antes de separar o pedido. <a href="/#receita">Como apresentar a receita</a></p>' : ''}
      ${p.disponivel ? '' : '<p class="aviso">Em falta agora. Ligue para saber quando chega.</p>'}
      <div class="ficha-botoes">${botaoPor(p, 'botao')}${n && p.disponivel ? `<button class="botao claro" type="button" data-por="${esc(p.slug)}" data-qtd="${n}">Levar ${n} por ${reais(totalDe(p.preco, n, d))}</button>` : ''}${remedio ? '<a class="botao claro" href="tel:${TELEFONE}">Falar com o farmacêutico</a>' : ''}</div>
      ${remedio ? `<dl class="ficha-dados">${dado('Princípio ativo', p.ativo)}${dado('Apresentação', p.detalhe)}${dado('Registro na Anvisa', p.registro)}${dado('Detentor do registro', p.detentor)}</dl>` : ''}
      ${['remedios', 'vitaminas'].includes(p.corredor) || p.ativo ? '<p class="nota">Leia a bula ou o rótulo. Se os sintomas persistirem, procure um médico. Em dúvida, fale com o farmacêutico.</p>' : ''}`;
}
