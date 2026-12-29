import { $, $$, el } from './util.js';
import { loja, aoMudarLoja } from './comum.js';
import { capsulas } from './capsulas.js';
import { borda } from './borda.js';
import { rotaNaRolagem } from './rota.js';
import { esteira } from './esteira.js';
import { botaoPor, esc, preco, selo, menor } from './modelos.js';
const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- Abertura em tela cheia: desconta a altura real do cabeçalho, que muda com o tamanho da tela e com o aviso do topo ----
const medirCima = () => document.documentElement.style.setProperty('--cima', `${$('.abertura').offsetTop}px`);
medirCima(); const olhaCima = new ResizeObserver(medirCima); [$('.faixa'), $('.topo')].forEach((x) => x && olhaCima.observe(x));

// ---- Pílulas 3D da abertura e prateleira sem fim dos destaques ----
capsulas(calmo); borda($('#borda'), calmo);
const prateleira = $('#prateleira'); esteira($('#vitrine'), prateleira, $$('[data-passo]'), calmo);
// Os produtos só começam a cair quando as fotos da frente estão prontas, para a entrada não engasgar.
// No CSS a queda espera 1,6 s; aqui ela é adiantada. Se este arquivo falhar, os produtos aparecem do mesmo jeito.
const naTela = new Promise((r) => { if (calmo) return r(); prateleira.classList.add('espera'); new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); r(); } }, { rootMargin: '0px 0px -60px' }).observe(prateleira); }); // a queda só acontece quando dá para ver
Promise.all([naTela, Promise.race([Promise.all($$('img', prateleira).slice(0, 6).map((i) => i.decode().catch(() => {}))), new Promise((r) => setTimeout(r, 1200))])]).then(() => requestAnimationFrame(() => { prateleira.classList.remove('espera');
  for (const x of prateleira.getAnimations({ subtree: true })) if (/^(pousar|surgir)/.test(x.animationName ?? '') && Number(x.currentTime) < 1600) x.currentTime = 1600;
}));

// ---- Rotinas ----
const ROTINAS = [
  { nome: 'Pele', c: 'pele', itens: [['neutrogena-hydro-boost-gel', .46], ['cetaphil-locao-473', 1], ['nivea-creme-lata-56', .5]] },
  { nome: 'Bebê', c: 'bebe', itens: [['johnsons-baby-shampoo-200', .78], ['pampers-confort-sec-m-70', 1], ['hipoglos-40g', .2]] },
  { nome: 'Cabelos', c: 'cabelos', itens: [['pantene-hidratacao-400', 1], ['seda-liso-perfeito-325', .96], ['head-shoulders-anticoceira-400', .98]] },
  { nome: 'Sorriso', c: 'higiene', ver: ['Ver higiene bucal', '&so=bucal'], itens: [['listerine-cool-mint-500', 1], ['escova-oral-b-123', .82], ['fio-dental-oral-b-50m', .52]] }
];
const abas = $('#abas'), palco = $('#palco');
loja.then((dados) => {
  let { achar } = dados, atual = 0, pintado = '';
  const mostrar = (n, focar) => {
    atual = n; const r = ROTINAS[n], itens = r.itens.map(([s, alt]) => [achar.get(s), alt]).filter(([p]) => p);
    $$('button', abas).forEach((b, i) => { b.setAttribute('aria-selected', String(i === n)); b.tabIndex = i === n ? 0 : -1; }); if (focar) abas.children[n].focus();
    palco.className = `palco c-${r.c}`; palco.setAttribute('aria-labelledby', `aba-${n}`);
    const html = `<div class="palco-fotos">${itens.filter(([p]) => p.foto).map(([p, alt], i) => `<img${menor(p.foto, 260)} src="${esc(p.foto)}" alt="" style="--alt:${alt};--n:${i}">`).join('')}</div><div class="palco-lista"><ul>${itens.map(([p]) => `<li><span>${esc(p.nome)}<small>${esc(p.detalhe)}</small>${selo(p)}</span>${preco(p)}${botaoPor(p)}</li>`).join('')}</ul><a href="/produtos?corredor=${r.c}${r.ver?.[1] ?? ''}">${esc(r.ver?.[0] ?? `Ver tudo em ${dados.corredores.find((x) => x.id === r.c)?.nome ?? r.nome}`)}</a></div>`;
    if (pintado !== html) { palco.innerHTML = html; pintado = html; }
  };
  abas.append(...ROTINAS.map((r, i) => el('button', { type: 'button', role: 'tab', id: `aba-${i}`, class: `c-${r.c}`, 'aria-controls': 'palco', onclick: () => mostrar(i) }, r.nome)));
  abas.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); mostrar(([...abas.children].indexOf(document.activeElement) + d + ROTINAS.length) % ROTINAS.length, true); } });
  mostrar(0); aoMudarLoja((d) => { achar = d.achar; mostrar(atual); });
  // As fotos das outras abas só vêm quando esta parte está chegando na tela
  new IntersectionObserver(([e], o) => { if (!e.isIntersecting) return; o.disconnect(); ROTINAS.flatMap((r) => r.itens).forEach(([f]) => { const p = achar.get(f); if (p?.foto) { const i = new Image(), m = /srcset="([^"]+)" sizes="([^"]+)"/.exec(menor(p.foto, 260)); if (m) { i.sizes = m[2]; i.srcset = m[1]; } i.src = p.foto; } }); }, { rootMargin: '500px' }).observe(palco);
}).catch(() => { $('#rotina').hidden = true; });

// ---- Do balcão até a porta, conduzido pela rolagem ----
rotaNaRolagem($('#entrega'), calmo);

// ---- Serviços ----
const whats = $('.faixa a[href*="wa.me"]').href;
$('#servicos').append(...[['Medição de pressão', 'a medição de pressão'], ['Teste de glicose', 'o teste de glicose'], ['Aplicação de injetáveis', 'a aplicação de injetáveis'], ['Testes de Covid e Influenza', 'os testes rápidos de Covid e Influenza'], ['Aplicação de brincos', 'a aplicação de brincos']].map(([n, f]) => el('li', {}, el('a', { href: `${whats}?text=${encodeURIComponent(`Oi! Quero saber o horário e o valor para ${f}.`)}`, target: '_blank', rel: 'noopener' }, el('b', {}, n), el('span', {}, 'Perguntar', el('span', { class: 'so-leitor' }, ' no WhatsApp'))))));

// ---- Antes de pedir: no computador há sempre uma resposta aberta; no celular cada pergunta abre e fecha no lugar ----
const perguntas = $('#perguntas'), itens = [...perguntas.children], largo = matchMedia('(min-width: 861px)');
const marcar = (li, sim) => { li.classList.toggle('aberta', sim); $('button', li).setAttribute('aria-expanded', String(sim)); };
const abrir = (li) => { if (largo.matches) itens.forEach((x) => marcar(x, x === li)); else marcar(li, true); };
perguntas.classList.add('pronta');
itens.forEach((li) => $('button', li).addEventListener('click', () => { if (!largo.matches && li.classList.contains('aberta')) marcar(li, false); else abrir(li); }));
largo.addEventListener('change', () => { if (largo.matches) abrir(itens.find((x) => x.classList.contains('aberta')) ?? itens[0]); });
const pelaEndereco = () => { const li = itens.find((x) => x.id && `#${x.id}` === location.hash); if (li) abrir(li); }; addEventListener('hashchange', pelaEndereco); pelaEndereco();

// ---- Movimentos que só acontecem quando dá para ver ----
if (!calmo) {
  const papel = $('#papel'), batimento = $('#batimento'); papel.classList.add('espera');
  new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); papel.classList.replace('espera', 'visto'); } }, { threshold: .4 }).observe(papel);
  new IntersectionObserver(([e]) => batimento.classList.toggle('vivo', e.isIntersecting)).observe(batimento);
}
