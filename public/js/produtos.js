import { $, $$, el } from './util.js';
import { loja, aoMudarLoja, buscar, eSintoma, icone, pedirAoBalcao, termo } from './comum.js';
import { cartao, foto, reais } from './modelos.js';
import { cadaSai } from './precos.js';
// Parte de um corredor, para links que prometem só aquele assunto
const PARTES = { bucal: { corredor: 'higiene', titulo: 'Higiene bucal', serve: (p) => /(^|[^a-zà-ú])(dentes?|dental|bucal)([^a-zà-ú]|$)/i.test(`${p.nome} ${p.termos ?? ''}`) } };
const area = $('#resultado'), filtros = $('#filtros'), ordem = $('#ordem');
try {
  let { produtos, corredores } = await loja; const custa = (p) => cadaSai(p.preco, p.desconto ?? { tipo: 'nenhum', leve: 1 });
  const elo = (id, nome) => el('a', { href: id ? `?corredor=${id}` : '/produtos', class: id ? `c-${id}` : '', 'data-c': id }, id ? el('span', { class: 'bola' }, icone(id)) : null, nome);
  const ofertas = elo('ofertas', 'Ofertas'); ofertas.className = 'f-ofertas'; $('use', ofertas).setAttribute('href', '/img/icones.svg#desconto'); const verOfertas = () => { ofertas.hidden = !produtos.some((p) => p.desconto); }; verOfertas();
  filtros.append(elo('', 'Todos'), ofertas, ...corredores.map((c) => elo(c.id, c.nome)));
  const qual = () => (history.state?.q ?? '').trim().slice(0, 80);
  { const u = new URLSearchParams(location.search), q = u.get('q') ?? (termo.pegar() || (history.state?.q ?? '')); u.delete('q'); history.replaceState({ q }, '', u.size ? `?${u}` : '/produtos'); } // endereço antigo com o termo: limpa
  // Mesmo nome em outra dose ou tamanho: separado, só para conferir, sem botão de compra
  const outras = (r) => (r.outros?.length ? el('section', { class: 'outras' }, el('h2', {}, r.tamanho ? 'Outros tamanhos' : 'Outras apresentações'), el('p', { class: 'nota' }, r.tamanho ? 'Não são o tamanho que você escreveu.' : r.outros.some((p) => p.corredor === 'remedios' || p.receita) ? 'Não são o que você escreveu. Remédio não se troca por conta própria: confira antes com o farmacêutico.' : 'Não são o que você escreveu.'), el('ul', {}, r.outros.slice(0, 6).map((p) => { const a = el('a', { href: `/produto/${p.slug}` }, el('span', {}, p.nome, el('small', {}, p.detalhe)), el('b', {}, reais(p.preco))); a.insertAdjacentHTML('afterbegin', foto(p, { largura: 56 })); return el('li', {}, a); }))) : null);
  const mostrar = () => {
    const u = new URLSearchParams(location.search), q = qual(), ofs = u.get('corredor') === 'ofertas', c = ofs ? { id: 'ofertas', titulo: 'Ofertas de agora' } : corredores.find((x) => x.id === u.get('corredor')), parte = PARTES[u.get('so')], so = c && parte?.corredor === c.id ? parte : null;
    ordem.value = ['preco', 'nome'].includes(u.get('ordem')) ? u.get('ordem') : ''; $('#q').value = q;
    const achado = q ? buscar(produtos, q) : { lista: produtos }; const tudo = achado.lista.length; let l = achado.lista; if (c) l = l.filter((p) => ofs ? p.desconto : p.corredor === c.id && (!so || so.serve(p)));
    if (ordem.value === 'preco') l = [...l].sort((a, b) => custa(a) - custa(b)); if (ordem.value === 'nome') l = [...l].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    $('#titulo').textContent = q ? `Resultados para “${q}”` : so?.titulo ?? c?.titulo ?? 'Todos os produtos'; document.title = `${q ? 'Resultado da busca' : $('#titulo').textContent} | Vital Farma`;
    $('#sobre-lista').hidden = !q && !c && !ordem.value; $('#sobre-lista').replaceChildren(...[q ? el('button', { type: 'button', class: 'elo', onclick: () => ir(() => {}, '') }, 'Limpar busca') : null, so ? el('button', { type: 'button', class: 'elo', onclick: () => ir((x) => x.delete('so')) }, `Ver tudo em ${c.nome}`) : null, c || ordem.value ? el('button', { type: 'button', class: 'elo', onclick: () => ir((x) => { x.delete('corredor'); x.delete('so'); x.delete('ordem'); }) }, 'Limpar filtros') : null].filter(Boolean));
    const conta = l.length === 1 ? '1 produto' : `${l.length} produtos`; $('#conta').textContent = achado.aproximado && l.length ? `Não achei exatamente isso. ${l.length === 1 ? 'Este é o mais parecido.' : `Estes ${l.length} são os mais parecidos.`}` : conta;
    $$('a', filtros).forEach((a) => { if (a.dataset.c === (c?.id ?? '')) { a.setAttribute('aria-current', 'true'); filtros.scrollTo({ left: a.offsetLeft - filtros.clientWidth / 2 + a.offsetWidth / 2 }); } else a.removeAttribute('aria-current'); });
    ordem.options[0].textContent = q ? 'Mais parecidos primeiro' : 'Ordem da loja'; $('.ordem').hidden = l.length < 2;
    if (l.length) area.innerHTML = `<ul class="grade">${l.map((p, n) => `<li style="--n:${n}">${cartao(p)}</li>`).join('')}</ul>`;
    else if (q && c && tudo) area.replaceChildren(el('div', { class: 'vazio' }, el('p', {}, `Nada para “${q}” em ${ofs ? 'Ofertas' : c.nome}, mas há ${tudo === 1 ? '1 resultado' : `${tudo} resultados`} no resto da loja.`), el('button', { type: 'button', class: 'botao', onclick: () => ir((x) => { x.delete('corredor'); x.delete('so'); }) }, 'Ver em toda a loja')));
    else if (achado.semApresentacao) area.replaceChildren(el('div', { class: 'vazio' }, el('h2', {}, 'Não encontrei essa apresentação.'), el('p', {}, `“${q}” não está no site. Se quiser, o balcão procura e responde se tem e por quanto. Nada é cobrado sem você aprovar.`), el('div', { class: 'vazio-acoes' }, el('button', { class: 'botao', type: 'button', onclick: () => pedirAoBalcao(q) }, `Pedir “${q}” ao balcão`), $('a[href^="tel:"]') ? el('a', { class: 'botao claro', href: $('a[href^="tel:"]').href }, 'Falar com o farmacêutico') : null, el('button', { class: 'botao claro', type: 'button', onclick: () => { $('#q').focus(); $('#q').select(); } }, 'Revisar busca'))));
    else if (ofs) area.replaceChildren(el('div', { class: 'vazio' }, el('p', {}, 'As ofertas terminaram por enquanto.'), el('a', { class: 'botao', href: '/produtos' }, 'Ver todos os produtos')));
    else area.replaceChildren(el('div', { class: 'vazio' }, eSintoma(q)
      ? el('p', {}, 'Para escolher um remédio pelo que você sente, fale antes com o farmacêutico. O telefone está no topo da página.')
      : el('p', {}, q ? 'Não encontrei esse produto no site, mas o balcão pode ter. Ele informa o preço e você aprova antes de o pedido seguir.' : 'Nenhum produto neste corredor agora.'), el('div', { class: 'vazio-acoes' }, eSintoma(q) || !q ? null : el('button', { class: 'botao', type: 'button', onclick: () => pedirAoBalcao(q) }, `Pedir “${q}” ao balcão`), q ? el('button', { class: 'botao claro', type: 'button', onclick: () => { $('#q').focus(); $('#q').select(); } }, 'Editar busca') : el('a', { class: 'botao', href: '/produtos' }, 'Ver todos os produtos'))));
    const o = outras(achado); if (o && !eSintoma(q)) area.append(o);
  };
  const ir = (muda, q = qual()) => { const u = new URLSearchParams(location.search); muda(u); const s = u.toString(); history.pushState({ q }, '', s ? `?${s}` : '/produtos'); mostrar(); };
  document.addEventListener('vf-busca', (e) => { e.preventDefault(); ir((u) => { u.delete('corredor'); u.delete('so'); }, e.detail); scrollTo({ top: 0, behavior: 'instant' }); });
  filtros.addEventListener('click', (e) => { const a = e.target.closest('a'); if (!a || e.metaKey || e.ctrlKey) return; e.preventDefault(); ir((u) => { u.delete('so'); if (a.dataset.c) u.set('corredor', a.dataset.c); else u.delete('corredor'); }); });
  ordem.addEventListener('change', () => ir((u) => { if (ordem.value) u.set('ordem', ordem.value); else u.delete('ordem'); }));
  addEventListener('popstate', mostrar); { const cedo = document.activeElement === $('#q') ? $('#q').value : ''; mostrar(); if (cedo) $('#q').value = cedo; } // quem já estava digitando não perde o texto
  // Guarda filtro e posição para o "Voltar à lista" da ficha e para o botão voltar do navegador
  try { const aqui = () => location.pathname + location.search, volta = sessionStorage.getItem('vf-voltando') || performance.getEntriesByType('navigation')[0]?.type === 'back_forward'; if (volta && sessionStorage.getItem('vf-lista') === aqui() && (sessionStorage.getItem('vf-lista-q') ?? '') === qual()) scrollTo({ top: Number(sessionStorage.getItem('vf-lista-y')) || 0, behavior: 'instant' }); sessionStorage.removeItem('vf-voltando');
    addEventListener('pagehide', () => { sessionStorage.setItem('vf-lista', aqui()); sessionStorage.setItem('vf-lista-q', qual()); sessionStorage.setItem('vf-lista-y', String(Math.round(scrollY))); }); } catch { /* sem armazenamento */ }
  aoMudarLoja((d) => { ({ produtos } = d); verOfertas(); const digitando = $('#q').value, foco = document.activeElement === $('#q'); mostrar(); if (foco) $('#q').value = digitando; });
} catch { area.replaceChildren(el('div', { class: 'vazio' }, el('p', {}, 'Não consegui carregar os produtos. Confira a internet.'), el('button', { class: 'botao', type: 'button', onclick: () => location.reload() }, 'Tentar de novo'))); }
