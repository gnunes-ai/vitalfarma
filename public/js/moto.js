// Uma pose da moto a partir de números. O botão de confirmar e a rua da entrega usam a mesma peça.
import { $, $$ } from './util.js';
export const entre = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));
export const freia = (t) => 1 - (1 - t) ** 3.2, arranca = (t) => t ** 2.3, macio = (t) => t * t * (3 - 2 * t), sobe = (t) => 1 - (1 - t) ** 2, cai = (t) => t * t;
export const misto = (a, b, t) => a + (b - a) * t;
// Vai e volta amortecido: usado para a suspensão e para a sacolinha assentar
export const mola = (t, forca = 1) => (t <= 0 || t >= 1 ? 0 : forca * Math.exp(-4.2 * t) * Math.sin(t * Math.PI * 3.2) * (1 - t));
const BAU = [41, 95]; // fundo do baú, no desenho da moto
const GRAUS = 360 / (2 * Math.PI * 24); // giro da roda por unidade andada: ela nunca patina

// Pulo da sacolinha entre o chão e o baú. t = 0 no chão, t = 1 guardada.
export function pulo(t, [x, y], topo = -4) {
  const alto = t < .5 ? misto(y, topo, sobe(t / .5)) : misto(topo, BAU[1], cai((t - .5) / .5));
  return { x: misto(x, BAU[0], macio(t)), y: alto, escala: misto(1, .74, macio(entre(t, .35, 1))), giro: Math.sin(t * Math.PI) * 13 };
}
export function montarMoto(svg) {
  const g = (s) => $(s, svg), corpos = $$('.m-corpo', svg), rodas = $$('.m-roda', svg), itens = $$('.m-item', svg), tampa = g('.m-tampa'), sacola = g('.m-sacola'), vento = g('.m-vento'), gosto = g('.m-gosto'), luz = g('.m-luz');
  const n = (v) => v.toFixed(2), por = (x, k, v) => { if (x.getAttribute(k) !== v) x.setAttribute(k, v); }; // valor igual não repinta a peça
  return ({ andou = 0, inclina = 0, desce = 0, abre = 0, bolsa = null, amassa = 0, produtos = [], corre = 0, farol = 0, coracao = 0 }) => {
    corpos.forEach((c) => por(c, 'transform', `translate(0 ${n(desce)}) rotate(${n(inclina)} 125 158)`));
    rodas.forEach((r) => por(r, 'transform', `translate(${r.dataset.x} ${r.dataset.y}) rotate(${n((andou * GRAUS) % 360)})`));
    por(tampa, 'transform', `rotate(${n(abre * 78)} 74 51)`);
    por(sacola, 'visibility', bolsa ? 'visible' : 'hidden');
    if (bolsa) { const e = bolsa.escala ?? 1; por(sacola, 'transform', `translate(${n(bolsa.x)} ${n(bolsa.y)}) rotate(${n(bolsa.giro ?? 0)} 0 -27) scale(${n(e * (1 + amassa * .7))} ${n(e * (1 - amassa))})`); }
    itens.forEach((i, k) => { const p = produtos[k]; por(i, 'visibility', p ? 'visible' : 'hidden'); if (p) por(i, 'transform', `translate(${n(p.x)} ${n(p.y)}) rotate(${n(p.giro)})`); });
    por(vento, 'opacity', n(corre * .8)); por(luz, 'opacity', n(farol));
    por(gosto, 'visibility', coracao > 0 && bolsa ? 'visible' : 'hidden'); if (coracao > 0 && bolsa) { const s = coracao < 1 ? sobe(coracao) * (1 + mola(coracao, .9)) : 1; por(gosto, 'transform', `translate(${n(bolsa.x)} ${n(bolsa.y - 66 - sobe(Math.min(1, coracao)) * 40)}) scale(${n(s)})`); }
  };
}
