import test from 'node:test';
import assert from 'node:assert/strict';
import { PRODUTOS } from '../src/produtos.mjs';
import { buscar, eSintoma, simples } from '../public/js/busca.js';

const primeiro = (q) => { const p = buscar(PRODUTOS, q).lista[0]; return p ? simples(`${p.nome} ${p.marca}`) : 'nada'; };
const CASOS = {
  pantne: 'pantene', pantenne: 'pantene', dorfex: 'dorflex', dorfrex: 'dorflex', 'dor flex': 'dorflex', tilenol: 'tylenol', tyleno: 'tylenol', xampu: 'shampoo', shampo: 'shampoo', lozartana: 'losartana', bandaid: 'band-aid', 'band aid': 'band-aid', bandeide: 'band-aid',
  nivia: 'nivea', cetafil: 'cetaphil', listerini: 'listerine', novaugina: 'novalgina', pampres: 'pampers', hipogloz: 'hipoglos', buscopam: 'buscopan', rexna: 'rexona', neutrojena: 'neutrogena', oralb: 'oral-b', colgat: 'colgate', metiolate: 'merthiolate', ibuprofeno: 'advil', ibuprofen: 'advil',
  'frauda pampers': 'pampers', dipironna: 'dipirona|novalgina|dorflex|neosaldina|buscopan|benegrip', 'protetor sola': 'protetor solar', dezodorante: 'desodorante', 'pasta de dente': 'creme dental', camizinha: 'preservativo', xiclete: 'goma', centrun: 'centrum', redoxom: 'redoxon', 'shampoo pantne': 'pantene', trydent: 'trident', haus: 'halls', vik: 'vick', 'vick vaporube': 'vick', enno: 'eno', 'tylenol 750': 'tylenol'
};
test('acha o produto mesmo escrito errado', () => {
  const erros = Object.entries(CASOS).filter(([q, a]) => !a.split('|').some((x) => primeiro(q).includes(x))).map(([q]) => `${q} -> ${primeiro(q)}`);
  assert.deepEqual(erros, []);
});

test('uma letra faltando, trocada, dobrada ou invertida em qualquer posição do nome', () => {
  const NOMES = ['dorflex', 'neosaldina', 'novalgina', 'tylenol', 'buscopan', 'benegrip', 'cimegripe', 'strepsils', 'sorine', 'luftal', 'epocler', 'claritin', 'losartana', 'metformina', 'sinvastatina', 'lavitan', 'centrum', 'redoxon', 'colgate', 'listerine', 'rexona', 'always', 'cotonetes', 'elseve', 'pantene', 'anthelios', 'neutrogena', 'cetaphil', 'bepantol', 'episol', 'pampers', 'huggies', 'hipoglos', 'merthiolate', 'rinosoro', 'micropore', 'trident', 'jontex'];
  let total = 0; const falhas = [];
  for (const n of NOMES) for (let i = 0; i < n.length; i++) for (const q of [n.slice(0, i) + n.slice(i + 1), n.slice(0, i) + 'x' + n.slice(i + 1), n.slice(0, i) + n[i] + n.slice(i), i ? n.slice(0, i - 1) + n[i] + n[i - 1] + n.slice(i + 1) : n]) {
    total++; const r = buscar(PRODUTOS, q).lista.slice(0, 3); if (!r.some((p) => simples(p.nome).includes(n))) falhas.push(`${q} (${n})`);
  }
  assert.ok(falhas.length === 0, `${falhas.length} de ${total}: ${falhas.slice(0, 20).join(', ')}`);
});

test('cada letra digitada até o fim do nome mantém o produto na lista', () => {
  for (const n of ['dorflex', 'pantene', 'listerine', 'hipoglos', 'losartana', 'neutrogena', 'pampers']) for (let i = n === 'dorflex' ? 4 : 3; i <= n.length; i++) assert.ok(buscar(PRODUTOS, n.slice(0, i)).lista.slice(0, 6).some((p) => simples(p.nome).includes(n)), n.slice(0, i));
});

test('busca certa não mistura parecidos', () => {
  const r = buscar(PRODUTOS, 'seda'); assert.equal(r.aproximado, false); assert.ok(r.lista.every((p) => p.marca === 'Seda'), r.lista.map((p) => p.nome).join());
  assert.equal(buscar(PRODUTOS, 'pantne').aproximado, true);
  assert.ok(buscar(PRODUTOS, 'shampoo').lista.length >= 4);
});

test('sintoma, mesmo com erro, não vira sugestão de remédio', () => {
  for (const q of ['dor', 'dor de cabeça', 'febre', 'febri', 'gripe', 'diareia', 'tosse seca', 'enxaqueca', 'pressão alta', 'dor de garganta', 'remedio para azia']) {
    assert.ok(eSintoma(q), q); assert.deepEqual(buscar(PRODUTOS, q).lista.filter((p) => p.corredor === 'remedios').map((p) => p.nome), [], q);
  }
});

test('texto sem sentido ou estranho não quebra nem inventa', () => {
  for (const q of ['', ' ', 'qwzxkj', '%%%', '<b>', '999999', 'a'.repeat(80)]) assert.equal(buscar(PRODUTOS, q).lista.length, 0, q);
});
