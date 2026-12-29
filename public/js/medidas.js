// Lê dose, tamanho, quantidade e forma, na busca e no cadastro. Isto é exigência: "100 mg" nunca é parecido com "50 mg".
const semAcento = (t) => String(t ?? '').replace(/[µμ]/g, 'u').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const numero = (t) => Number(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(',', '.'));
const N = String.raw`(?<![a-z\d.,])(\d+(?:[.,]\d+)*)`, FIM = String.raw`(?![a-z\d])`;

// [unidades escritas, grandeza, quanto vale na unidade base]
const UNIDADES = [
  ['mcg|ug|microgramas?', 'mg', .001], ['mg|miligramas?', 'mg', 1], ['kg|quilos?', 'mg', 1e6], ['grs?|gramas?|g', 'mg', 1000],
  ['uis?|u\\.i\\.', 'ui', 1], ['ml|mililitros?', 'ml', 1], ['litros?|l', 'ml', 1000], ['%', '%', 1], ['mm', 'mm', 1], ['cm', 'mm', 10], ['metros?|m', 'mm', 1000]
];
const CONTADOS = 'unidades?|unid|und|un|comprimidos?|comp|cprs?|cps?|capsulas?|caps|drageas?|pastilhas?|tabletes?|saches?|flaconetes?|ampolas?|fraldas?|absorventes?|lencos|rolos?|pares|hastes';
const FORMAS = { comprimido: 'comprimidos?', capsula: 'capsulas?', dragea: 'drageas?', gotas: 'gotas?', xarope: 'xaropes?', pastilha: 'pastilhas?', sache: 'saches?', flaconete: 'flaconetes?', ampola: 'ampolas?|injetave(?:l|is)', efervescente: 'efervescentes?', pomada: 'pomadas?', spray: 'sprays?' };
const TAMANHOS = { rn: 'RN', p: 'P', m: 'M', g: 'G', gg: 'GG', xg: 'XG', xxg: 'XXG', eg: 'EG', pequena: 'P', pequeno: 'P', media: 'M', medio: 'M', grande: 'G' };
const COM_TAMANHO = /\b(fr[au]+[ld]?das?|absorventes?|pampers|huggies|luvas?)\b/;
const VITAMINAS = [[/colecalciferol|vitamina d/, 'd'], [/ascorbic|vitamina c/, 'c'], [/tocoferol|vitamina e/, 'e'], [/cobalamina|vitamina b12/, 'b12'], [/tiamina|vitamina b1\b/, 'b1'], [/piridoxina|vitamina b6/, 'b6'], [/retinol|vitamina a\b/, 'a']];
const re = (t) => new RegExp(t, 'g');
const MEDIDAS = UNIDADES.map(([u, tipo, vale]) => [re(`${N}\\s*(?:${u})${u === '%' ? '' : FIM}`), tipo, vale]);
const CONTA = re(`${N}\\s*(${CONTADOS})${FIM}`), FPS = re(`(?<![a-z])(?:fps|fator)\\s*${N.replace(/^\(\?<!.*?\]\)/, '')}\\+?`), SOLTO = re(`${N}[a-z]{0,3}${FIM}`);

// { resto, exige: [{ tipo, valor, escrito }] }: "resto" é só o nome, para a busca que aceita erro de digitação.
export function lerMedidas(texto, { cadastro = false } = {}) {
  let s = ` ${semAcento(texto)} `; const exige = []; const tira = (r, f) => { s = s.replace(r, (...m) => { exige.push(...[f(...m)].flat()); return ' '; }); };
  const usaTamanho = COM_TAMANHO.test(s) || /\btam(anho)?\b/.test(s);
  tira(/(?<![a-z])vit(?:amina)?s?\.?\s*([abcdek]\d{0,2})(?![a-z\d])/g, (e, l) => ({ tipo: 'vitamina', valor: l.replace(/^([cdek])\d+$/, '$1'), escrito: `vitamina ${l.toUpperCase()}` }));
  tira(FPS, (e, n) => ({ tipo: 'fps', valor: numero(n), escrito: `FPS ${n}` }));
  s = s.replace(/(\d)\s*x\s*(?=\d)/g, '$1 ');
  tira(/(?<![a-z\d.,])(\d+(?:[.,]\d+)*)\s*mg\s*\/\s*(\d+(?:[.,]\d+)*)?\s*ml(?![a-z\d])/g, (e, a, b) => ({ tipo: 'mg/ml', valor: numero(a) / (b ? numero(b) : 1), escrito: e.trim() }));
  tira(CONTA, (e, n, u) => [{ tipo: 'un', valor: numero(n), escrito: e.trim() }, ...Object.entries(FORMAS).filter(([, f]) => new RegExp(`^(?:${f})$`).test(u)).map(([f]) => ({ tipo: 'forma', valor: f, escrito: u }))]);
  for (const [r, tipo, vale] of MEDIDAS) {
    if (usaTamanho && !cadastro && /metros/.test(r.source)) continue; // "fralda 70 m" não é metro
    tira(r, (e, n) => ({ tipo, valor: Math.round(numero(n) * vale * 1e6) / 1e6, escrito: e.trim() }));
  }
  const semNumero = s; tira(SOLTO, (e, n) => ({ tipo: 'numero', valor: numero(n), escrito: n }));
  if (usaTamanho) { s = s.replace(/\btam(anho)?\b/g, ' '); tira(re(`(?<![a-z\\d'-])(${Object.keys(TAMANHOS).sort((a, b) => b.length - a.length).join('|')})(?![a-z\\d'-])`), (e, t) => ({ tipo: 'tamanho', valor: TAMANHOS[t], escrito: TAMANHOS[t] })); }
  const antes = s, ate = exige.length;
  for (const [f, u] of Object.entries(FORMAS)) tira(re(`(?<![a-z\\d])(?:${u})(?![a-z\\d])`), (e) => ({ tipo: 'forma', valor: f, escrito: e.trim() }));
  if (!cadastro && !/[a-z]{2}/.test(s)) { s = antes; exige.length = ate; } // só "pastilha": aí a forma é o próprio nome procurado
  if (!/[a-z]{2}/.test(s) && !exige.length) s = semNumero;
  return { resto: s.trim(), exige };
}

// O que o cadastro do produto afirma. Sem a informação, não há como dizer que serve.
export function medidasDe(p) {
  const { exige } = lerMedidas(`${p.nome} , ${p.detalhe ?? ''}`, { cadastro: true }), tem = new Set(exige.map((x) => `${x.tipo}:${x.valor}`));
  const ativo = semAcento(p.ativo); for (const [r, v] of VITAMINAS) if (r.test(ativo)) tem.add(`vitamina:${v}`);
  const numeros = new Set([...`${semAcento(`${p.nome} ${p.detalhe ?? ''} ${p.termos ?? ''} ${p.ativo ?? ''}`)}`.matchAll(/(?<![a-z\d.,])\d+(?:[.,]\d+)*/g)].map((m) => numero(m[0]))); for (const x of exige) if (typeof x.valor === 'number') numeros.add(x.valor);
  return { tem, numeros };
}
export const atende = (m, exige, comeco = false) => exige.every((x, i) => (x.tipo === 'numero' ? m.numeros.has(x.valor) || (comeco && i === exige.length - 1 && [...m.numeros].some((n) => String(n).startsWith(String(x.valor)))) : m.tem.has(`${x.tipo}:${x.valor}`)));
