// Busca que entende erro de digitação no nome. Dose, tamanho e quantidade são lidos à parte (medidas.js) e nunca aproximados.
import { atende, lerMedidas, medidasDe } from './medidas.js';
export const simples = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const partir = (t) => t.split(/[^a-z0-9]+/).filter(Boolean);
const VAZIAS = new Set(['de', 'da', 'do', 'das', 'dos', 'para', 'pra', 'com', 'e', 'o', 'a', 'os', 'as', 'em', 'um', 'uma', 'remedio', 'medicamento']);

// Como a palavra soa: "xampu" e "shampoo", "tilenol" e "tylenol" viram a mesma coisa.
export const som = (p) => p.replace(/ph/g, 'f').replace(/[sc]h/g, 'x').replace(/oo/g, 'u').replace(/y/g, 'i').replace(/w/g, 'v').replace(/c(?=[ei])|z|ss/g, 's').replace(/qu(?=[ei])|k|q/g, 'c').replace(/g(?=[ei])/g, 'j')
  .replace(/h/g, '').replace(/n(?=[pb])/g, 'm').replace(/m$/, 'n').replace(/l(?=[^aeioul]|$)/g, 'u').replace(/([a-z])\1+/g, '$1');

// Letras trocadas, faltando, sobrando ou invertidas entre "a" e "b". "comeco" aceita que b ainda não foi escrita até o fim.
export function distancia(a, b, comeco = false) {
  let antes = [], linha = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const nova = [i];
    for (let j = 1; j <= b.length; j++) {
      const igual = a[i - 1] === b[j - 1];
      nova[j] = Math.min(linha[j] + 1, nova[j - 1] + 1, linha[j - 1] + (igual ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) nova[j] = Math.min(nova[j], antes[j - 2] + 1);
    }
    antes = linha; linha = nova;
  }
  return comeco ? Math.min(...linha.slice(Math.max(1, a.length - 1))) : linha[b.length];
}

const errosAceitos = (n) => (n < 3 ? 0 : n < 6 ? 1 : n < 9 ? 2 : 3);
// 100 é a palavra certa; de 80 para cima, certeza; abaixo disso, parecida.
function nota(t, p) {
  if (t.t === p.t) return 100;
  if (p.t.startsWith(t.t)) return 92 - Math.min(6, p.t.length - t.t.length) / 2;
  if (/\d/.test(t.t)) return 0; // número errado é outro produto
  if (t.s.length > 2 && t.s === p.s) return 88;
  if (t.s.length > 3 && p.s.startsWith(t.s)) return 82;
  if (t.t.length > 3 && p.t.includes(t.t)) return 74;
  const max = errosAceitos(t.t.length); if (!max || p.t.length < 3) return 0;
  const pelaFala = t.s.length * 2 > t.t.length; // "aaaaaa" soa como "a": aí o som não diz nada
  const inteira = Math.min(distancia(t.t, p.t), pelaFala ? distancia(t.s, p.s) + .5 : 9);
  const comeco = t.t.length > 3 ? Math.min(distancia(t.t, p.t, true), pelaFala ? distancia(t.s, p.s, true) + .5 : 9) + .6 : 9;
  const e = Math.min(inteira, comeco); if (e > max + .5) return 0;
  return 72 - e * 11 - (t.t[0] === p.t[0] || t.s[0] === p.s[0] ? 0 : 7) - Math.min(6, Math.abs(p.t.length - t.t.length));
}

const palavra = (t) => ({ t, s: som(t) });
const guardados = new WeakMap();
function indice(produtos) {
  if (guardados.has(produtos)) return guardados.get(produtos);
  const lista = produtos.map((p) => {
    const campo = (texto, peso) => { const l = partir(simples(texto)); return [...l, ...l.slice(1).map((x, i) => l[i] + x)].filter((x) => x.length > 1 || /\d/.test(x)).map((x) => ({ ...palavra(x), peso })); }; // junta vizinhas: "band-aid" também é "bandaid"
    return { p, medidas: medidasDe(p), palavras: [...campo(p.nome, 1), ...campo(p.marca, .97), ...campo(p.termos, .9), ...campo(p.ativo, .9), ...campo(p.detalhe, .8)] };
  });
  guardados.set(produtos, lista); return lista;
}

// Sintoma não vira sugestão de remédio: quem orienta é o farmacêutico.
const SINTOMAS = 'dor dores febre gripe gripado gripada resfriado resfriada resfriado tosse enjoo nausea vomito diarreia azia alergia enxaqueca colica insonia ansiedade garganta inflamacao inflamado infeccao ressaca tontura coceira queimacao'.split(' ').map(palavra);
const LIGADAS = /\bpressao (alta|baixa)\b|\bgases\b/;
export function eSintoma(q) {
  const s = simples(q); if (LIGADAS.test(s)) return true;
  return partir(s).some((t) => { const w = palavra(t); return SINTOMAS.some((x) => x.t === t || (t.length > 4 && (x.s === w.s || distancia(t, x.t) < 2))); });
}

// Só o nome: { lista, aproximado, outros }. Aproximado quer dizer que nada bateu certinho e estes são os mais parecidos.
function porNome(produtos, q) {
  const todas = partir(simples(q)); const uteis = todas.filter((t) => !VAZIAS.has(t)); const termos = (uteis.length ? uteis : todas).slice(0, 8).map(palavra);
  if (termos.map((t) => t.t).join('').length < 2) return { lista: [], aproximado: false };
  const sintoma = eSintoma(q), junto = termos.length > 1 ? palavra(termos.map((t) => t.t).join('')) : null;
  const vistas = new Map(); // cada palavra do catálogo é comparada uma vez só por busca
  const comparar = (t, w) => { let m = vistas.get(t); if (!m) vistas.set(t, m = new Map()); let n = m.get(w.t); if (n === undefined) m.set(w.t, n = nota(t, w)); return n; };
  const melhor = (t, item) => { let m = 0; for (const w of item.palavras) { const n = comparar(t, w) * w.peso; if (n > m) m = n; } return m; };
  const pontos = indice(produtos).map((item) => {
    const cada = termos.map((t) => melhor(t, item)), colada = junto ? melhor(junto, item) : 0, achou = cada.filter(Boolean).length;
    const media = cada.reduce((a, b) => a + b, 0) / termos.length, pior = Math.min(...cada);
    return colada > media ? { p: item.p, nota: colada, pior: colada, todas: true } : { p: item.p, nota: media, pior, todas: achou === termos.length, achou, forte: Math.max(...cada) };
  }).filter((x) => x.nota > 0);
  const mistura = (p) => (p.ativo ?? '').split('+').length;
  const ordenar = (l) => l.sort((a, b) => b.nota - a.nota || mistura(a.p) - mistura(b.p) || a.p.nome.length - b.p.nome.length).map((x) => x.p);
  const certas = pontos.filter((x) => x.todas && x.pior >= 64 && !(sintoma && x.p.corredor === 'remedios' && x.pior < 99)); // tudo que foi escrito aparece no produto
  if (certas.length) return { lista: ordenar(certas), aproximado: false };
  if (sintoma) return { lista: [], aproximado: false };
  // Faltou uma palavra: vale para sabonete, não para remédio ("losartana hidroclorotiazida" é outro remédio)
  let perto = pontos.filter((x) => x.todas), meio = []; if (!perto.length) { meio = pontos.filter((x) => x.forte >= 45 && x.achou * 2 >= termos.length); perto = meio.filter((x) => x.p.corredor !== 'remedios'); meio = meio.filter((x) => x.p.corredor === 'remedios' && x.forte >= 64); }
  if (!perto.length && meio.length) return { lista: [], aproximado: false, outros: ordenar(meio) };
  if (!perto.length) { // última tentativa: o nome mais parecido no geral, se for parecido de verdade
    const alvo = junto ?? termos[0]; if (alvo.t.length < 4 || /\d/.test(alvo.t)) return { lista: [], aproximado: false };
    perto = indice(produtos).map((item) => ({ p: item.p, nota: Math.max(...item.palavras.filter((w) => w.t.length > 3 && w.peso > .95).map((w) => 1 - distancia(alvo.s, w.s) / Math.max(alvo.s.length, w.s.length))) * 100 })).filter((x) => x.nota >= 50);
  }
  if (!perto.length) return { lista: [], aproximado: false };
  const topo = Math.max(...perto.map((x) => x.nota));
  return { lista: ordenar(perto.filter((x) => x.nota >= topo * .88)), aproximado: true };
}
// { lista, aproximado, semApresentacao, outros }
// lista: atende a tudo que foi escrito. outros: mesmo nome, em outra dose, tamanho ou quantidade; nunca misturados com a lista.
export function buscar(produtos, q, { digitando = false } = {}) {
  const { resto, exige } = lerMedidas(q); if (!exige.length) return { semApresentacao: false, outros: [], ...porNome(produtos, q) };
  const mede = new Map(indice(produtos).map((x) => [x.p, x.medidas])), serve = (p) => atende(mede.get(p), exige, digitando), temNome = /[a-z]{2}|[a-z]/.test(resto);
  if (!temNome) { const lista = exige.length === 1 && exige[0].tipo === 'numero' && String(exige[0].valor).length < 2 ? [] : produtos.filter(serve); const chave = exige.filter((x) => x.tipo === 'vitamina'), outros = lista.length || !chave.length ? [] : produtos.filter((p) => atende(mede.get(p), chave)); return { lista, aproximado: false, semApresentacao: outros.length > 0, outros, tamanho: false }; }
  const base = porNome(produtos, resto), lista = base.lista.filter(serve), outros = [...base.lista.filter((p) => !serve(p)), ...(base.outros ?? [])];
  return { lista, aproximado: base.aproximado && lista.length > 0, semApresentacao: !lista.length && outros.length > 0, outros, tamanho: exige.some((x) => x.tipo === 'tamanho') };
}
export const procurar = (produtos, q) => buscar(produtos, q).lista;
