// A rua entre a farmácia e a casa. Um número de 0 a 1 decide a cena inteira, então ela anda para a frente e para trás.
import { $, el } from './util.js';
import { montarMoto, pulo, entre, freia, macio, misto, mola, cai } from './moto.js';
export const ETAPAS = [0, .13, .5, .925]; // onde cada etapa começa
const K = .65, CHAO = 128, LUGAR = -46; // tamanho da moto na rua, altura da calçada e lugar da sacolinha no desenho dela

export function montarRota(raiz) {
  const mundo = $('.rota-mundo', raiz), chao = $('.rota-chao', raiz), farmacia = $('.rota-farmacia', raiz), casa = $('.rota-casa', raiz), carro = $('.rota-moto', raiz), morros = $('.rota-morros', raiz), bairro = $('.rota-bairro', raiz), tarde = $('.rota-tarde', raiz), folha = $('.c-folha', casa), posar = montarMoto($('.moto', carro));
  const acesas = [...casa.querySelectorAll('.c-acesa')]; let u = 1, saida = 0, porta = 0, viagem = 0, tela = 0, p = 0, enfeites = [], luzAntes = '', giroAntes = '';
  function medir() {
    const W = raiz.clientWidth, H = raiz.clientHeight; if (!W || !H) return; u = Math.min(H / 380, W / 470); tela = W / u;
    const margem = Math.max(6, (tela - Math.min(1232, W - 24) / u) / 2); viagem = Math.min(1500, Math.max(900, 2100 - tela)); saida = margem + 292; porta = viagem + tela - margem - 158;
    raiz.style.setProperty('--u', `${u}px`); mundo.style.width = `${(tela + viagem) * u}px`; morros.style.width = `${(tela + viagem * .12) * u}px`; bairro.style.width = `${(tela + viagem * .42) * u}px`;
    farmacia.style.left = `${margem * u}px`; casa.style.left = `${(porta - 285 - 14) * u}px`;
    enfeites.forEach((e) => e.remove()); enfeites = []; const tipos = ['jacaranda', 'poste', 'arvore', 'jacaranda', 'poste', 'arvore', 'arvore'], por = (x, t) => { const n = el('img', { src: `/img/${t}.svg`, alt: '', class: `rota-${t}`, draggable: false }); n.style.left = `${x * u}px`; enfeites.push(n); };
    for (let x = margem + 400, i = 0; x < porta - 570; x += 156, i++) por(x, tipos[i % tipos.length]);
    por(porta - 452, 'jacaranda'); for (let x = margem - 150, i = 2; x > -120; x -= 150, i++) por(x, tipos[i % tipos.length]); for (let x = porta + 60, i = 0; x < viagem + tela; x += 150, i++) por(x, tipos[i % tipos.length]);
    chao.after(...enfeites); desenhar(p);
  }
  function desenhar(n) {
    p = n; if (!tela) return;
    const vai = entre(p, .52, .9), camera = viagem * macio(entre(vai, .04, 1)), x = saida - (saida + 260) * (1 - freia(entre(p, .17, .33))) + (porta - saida) * macio(vai);
    const mover = (q, v) => { q.style.transform = `translate3d(${(-v * u).toFixed(2)}px,0,0)`; }; mover(mundo, camera); mover(morros, camera * .12); mover(bairro, camera * .42); carro.style.transform = `translate3d(${((x - camera) * u).toFixed(2)}px,0,0)`;
    // A sacolinha fica parada na calçada; quem anda é a moto
    const guarda = entre(p, .39, .455), entrega = entre(p, .925, .975), naFarmacia = LUGAR + (saida - x) / K, naCasa = LUGAR + (porta - x) / K; let bolsa;
    if (entrega > 0) bolsa = pulo(1 - entrega, [naCasa, CHAO]); else if (guarda > 0) bolsa = pulo(guarda, [naFarmacia, CHAO]); else if (p > .02) bolsa = { x: naFarmacia, y: misto(CHAO - 190, CHAO, cai(entre(p, .02, .07))) };
    const produtos = [0, 1, 2].map((i) => { const t = entre(p, .125 + i * .035, .18 + i * .035); return t > 0 && t < 1 ? { x: naFarmacia + (i - 1) * 9, y: misto(CHAO - 210, CHAO - 6, cai(t)), giro: (1 - t) * (i % 2 ? 50 : -50) } : null; });
    const toque = [.07, .18, .215, .25].reduce((s, t) => s + mola(entre(p, t, t + .05), t === .07 ? .24 : .1), 0) + mola(entre(p, .975, 1), .2);
    posar({ andou: x / K, inclina: mola(entre(p, .29, .37), 5) - 5 * macio(entre(p, .495, .52)) * (1 - macio(entre(p, .54, .6))) + mola(entre(p, .865, .925), 5), desce: mola(entre(p, .452, .49), 7), abre: macio(entre(p, .355, .385)) - macio(entre(p, .455, .485)) + macio(entre(p, .9, .925)) - macio(entre(p, .965, .985)), bolsa, amassa: guarda > 0 && entrega < 1 ? 0 : toque, produtos, corre: Math.sin(Math.PI * vai) ** .7, farol: entre(p, .55, .75), coracao: entre(p, .978, 1) });
    const chegando = entre(p, .62, .9); tarde.style.opacity = macio(chegando).toFixed(3); const luz = macio(entre(p, .74, .88)).toFixed(3), giro = `translate(190 0) scale(${(1 - .82 * macio(entre(p, .93, .97))).toFixed(3)} 1) translate(-190 0)`;
    if (luz !== luzAntes) { luzAntes = luz; acesas.forEach((a) => { a.style.opacity = luz; }); } if (giro !== giroAntes) { giroAntes = giro; folha.setAttribute('transform', giro); }
  }
  new ResizeObserver(medir).observe(raiz); medir();
  return { desenhar };
}

// Na página inicial quem conduz é a rolagem. Um amortecimento leve tira o degrau da roda do mouse.
export function rotaNaRolagem(secao, calmo) {
  const trilho = $('.entrega-trilho', secao), palco = $('.entrega-palco', secao), rua = $('.rota', secao), passos = [...secao.querySelectorAll('.tempo li')], linha = $('.tempo-cheio', secao), cena = montarRota(rua);
  let atual = 0, laco = 0, antes = 0, etapa = -1, perto = false, retirada = false, m = null;
  // As medidas só mudam quando a página muda de tamanho: medir a cada quadro travava a rolagem
  const medidas = () => { if (m) return m; const e = getComputedStyle(palco), r = rua.getBoundingClientRect(); return (m = { presa: e.position === 'sticky', inicio: trilho.getBoundingClientRect().top + scrollY - (parseFloat(e.top) || 0), curso: trilho.offsetHeight - palco.offsetHeight, rua: r.top + scrollY, tela: innerHeight }); }, presa = () => medidas().presa, inicio = () => medidas().inicio, curso = () => medidas().curso;
  const alvo = () => { if (calmo) return 1; if (presa()) return entre((scrollY - inicio()) / curso(), -.02, .96); const { rua: y, tela } = medidas(); return entre(tela * .8 - y + scrollY, 0, tela * .75); };
  function mostrar(p) {
    cena.desenhar(retirada ? p * .165 : p); const n = ETAPAS.findLastIndex((e) => p >= e - 1e-6), ini = ETAPAS[n], fim = ETAPAS[n + 1] ?? 1;
    linha.style.transform = `scaleX(${Math.min(1, (n + (n < 3 ? entre(p, ini, fim) : 0)) / 3).toFixed(4)})`;
    if (n !== etapa) { etapa = n; passos.forEach((li, i) => { li.classList.toggle('feito', i < n || n === 3); li.classList.toggle('agora', i === n); const b = li.firstElementChild; if (i === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); }); }
  }
  function quadro(agora) { const dt = Math.min((agora - (antes || agora - 16)) / 1000, .05), a = alvo(); antes = agora; atual += (a - atual) * (1 - Math.exp(-dt * 5.5)); if (Math.abs(a - atual) < .0004) atual = a; mostrar(atual); laco = atual !== a && perto ? requestAnimationFrame(quadro) : 0; }
  const acordar = () => { if (perto && !laco) { antes = 0; laco = requestAnimationFrame(quadro); } };
  // Retirada é outro caminho: a sacola fica pronta na farmácia e a moto não sai
  for (const b of secao.querySelectorAll('[data-modo]')) b.addEventListener('click', () => { retirada = b.dataset.modo === 'retirada'; for (const x of secao.querySelectorAll('[data-modo]')) x.setAttribute('aria-pressed', String(x === b)); for (const x of secao.querySelectorAll('[data-retirada]')) { x.dataset.entrega ??= x.textContent; x.textContent = retirada ? x.dataset.retirada : x.dataset.entrega; } $('#entrega-frase', secao).textContent = `Este é um exemplo${retirada ? ' de retirada' : ''}. No seu pedido, um link mostra em que etapa ele está.`; mostrar(atual); });
  atual = alvo(); mostrar(atual); addEventListener('scroll', acordar, { passive: true }); const remedir = () => { m = null; acordar(); }; addEventListener('resize', remedir); new ResizeObserver(remedir).observe(document.body);
  new IntersectionObserver(([e]) => { perto = e.isIntersecting; acordar(); }, { rootMargin: '30% 0px' }).observe(secao);
  passos.forEach((li, i) => li.firstElementChild.addEventListener('click', () => { if (calmo || !presa()) return; scrollTo({ top: inicio() + curso() * [.05, .3, .66, .97][i], behavior: 'smooth' }); }));
}

// No acompanhamento quem conduz é o andamento do pedido
export function rotaDoPedido(rua, calmo) {
  const cena = montarRota(rua); let atual = 0, laco = 0;
  return (ate) => { cancelAnimationFrame(laco); if (calmo) { atual = ate; cena.desenhar(ate); return; } const de = atual, tempo = 900 + Math.abs(ate - de) * 7000; let t0 = 0; const q = (t) => { t0 ||= t; const k = Math.min(1, (t - t0) / tempo); atual = misto(de, ate, k); cena.desenhar(atual); if (k < 1) laco = requestAnimationFrame(q); }; laco = requestAnimationFrame(q); };
}
