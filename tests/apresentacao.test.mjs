// Dose, tamanho e quantidade escritos na busca são exigência, não aproximação (auditoria 3, C01 e C06).
import test from 'node:test';
import assert from 'node:assert/strict';
import { PRODUTOS } from '../src/produtos.mjs';
import { buscar } from '../public/js/busca.js';
const nomes = (q, lista = PRODUTOS) => buscar(lista, q).lista.map((p) => p.nome);

test('dose que não existe nunca traz outra dose nem outro produto', () => {
  for (const q of ['losartana 100 mg', 'losartana 100mg', 'Losartana 100 MG', 'lozartana 100 mg', 'losartana 100', 'dipirona 500 mg', 'tylenol 500mg', 'sinvastatina 40 mg', 'puran 25 mcg', 'losartana 50 mcg', 'losartana 50/12,5 mg', 'protetor fps 99', 'losartana gotas', 'losartana 50 mg 60 comprimidos']) {
    const r = buscar(PRODUTOS, q); assert.deepEqual(r.lista.map((p) => p.nome), [], q);
  }
  const r = buscar(PRODUTOS, 'losartana 100 mg');
  assert.equal(r.semApresentacao, true); assert.deepEqual(r.outros.map((p) => p.nome), ['Losartana Potássica 50 mg']);
  assert.ok(!buscar(PRODUTOS, 'losartana 100 mg').outros.some((p) => /mega/i.test(p.nome)), 'Ômegafor não entra nem como outra apresentação');
});

test('dose certa filtra igual, com ou sem espaço, e entende unidades', () => {
  for (const q of ['losartana 50 mg', 'losartana 50mg', '50 mg losartana', 'lozartana 50mg', 'losartana 50', 'losartana 50 mg 30 comprimidos', 'losartana 0,05 g']) assert.deepEqual(nomes(q), ['Losartana Potássica 50 mg'], q);
  for (const q of ['novalgina 1 g', 'novalgina 1g', 'novalgina 1000 mg', 'novalgina 1.000mg', 'dipirona 1 g']) assert.deepEqual(nomes(q), ['Novalgina 1 g'], q);
  for (const q of ['puran 50 mcg', 'puran t4 50mcg', 'puran 50 µg']) assert.equal(nomes(q)[0], 'Puran T4 50 mcg', q);
  assert.match(nomes('omega 3 1000 mg')[0], /mega/i); assert.match(nomes('vitamina d 1000 ui')[0], /Addera/); assert.match(nomes('colgate total 12')[0], /Total 12/);
  for (const [q, n] of [['shampoo 400 ml', 'Pantene'], ['oral-b 1-2-3', '1-2-3'], ['elseve total 5', 'Total 5']]) assert.ok(nomes(q)[0]?.includes(n) || nomes(q).some((x) => x.includes(n)), `${q}: ${nomes(q)}`);
});

test('fralda por tamanho: M é M, G é G, e nunca GG ou XG', () => {
  const mais = [...PRODUTOS, ...['GG', 'XG', 'XXG', 'P', 'RN'].map((t) => ({ slug: `f-${t}`, nome: `Fralda Teste Noturna ${t}`, marca: 'Teste', detalhe: '30 unidades', corredor: 'bebe', preco: 100 }))];
  for (const [q, t] of [['fralda m', 'M'], ['frauda M', 'M'], ['fralda tamanho m', 'M'], ['fralda média', 'M'], ['fralda g', 'G'], ['FRALDA G', 'G'], ['fralda gg', 'GG'], ['fralda xg', 'XG'], ['fralda xxg', 'XXG'], ['fralda p', 'P'], ['fralda rn', 'RN']]) {
    const r = buscar(mais, q); assert.ok(r.lista.length, q); assert.ok(r.lista.every((p) => p.nome.split(' ').at(-1) === t), `${q}: ${r.lista.map((p) => p.nome)}`);
  }
  assert.match(nomes('fralda m')[0], /Pampers/); assert.match(nomes('fralda g')[0], /Huggies/); assert.deepEqual(nomes('pampers m').length, 1);
  const g = buscar(PRODUTOS, 'pampers g'); assert.deepEqual(g.lista, []); assert.ok(g.semApresentacao); assert.ok(g.outros.some((p) => /Pampers/.test(p.nome)));
  assert.ok(buscar(PRODUTOS, 'fralda m').outros.every((p) => !/ M$/.test(p.nome)), 'outros tamanhos ficam separados');
});

test('cadastro sem a dose não é dado como compatível', () => {
  const loja = [{ slug: 'x', nome: 'Losartana', marca: '', detalhe: '30 comprimidos', corredor: 'remedios', preco: 100, receita: true }];
  const r = buscar(loja, 'losartana 50 mg'); assert.deepEqual(r.lista, []); assert.equal(r.outros.length, 1);
});

test('remédio com uma palavra a mais que ele não tem não é sugerido como se fosse o mesmo', () => {
  assert.deepEqual(nomes('losartana hidroclorotiazida'), []);
});
