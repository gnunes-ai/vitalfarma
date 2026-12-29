import test from 'node:test';
import assert from 'node:assert/strict';
import { falta, totalDe } from '../public/js/precos.js';
import { pedido, subir } from './ajuda.mjs';

const t = subir(), A = 'dorflex-36', B = 'listerine-cool-mint-500';
const acha = async (slug) => (await t.chamar('GET', '/api/loja')).json.produtos.find((p) => p.slug === slug);
const criar = async (d) => { const r = await t.dono('POST', '/descontos', { produtos: [A], ...d }); assert.equal(r.status, 201, r.texto); return r.json; };
const tirar = (d) => t.dono('POST', `/descontos/${d.id}/excluir`, {});
const total = async (qtd, slug = A) => (await t.dono('POST', '/pedidos', { ...pedido, itens: [{ slug, qtd }] })).json.estimado;

test('contas de cada tipo', () => {
  const leve = { tipo: 'leve', leve: 3, pague: 2 };
  assert.deepEqual([1, 2, 3, 4, 6, 7].map((q) => totalDe(1000, q, leve)), [1000, 2000, 2000, 3000, 4000, 5000]);
  assert.deepEqual([2, 3, 4].map((q) => totalDe(1000, q, { tipo: 'pacote', leve: 3, valor: 2500 })), [2000, 2500, 3500]);
  assert.deepEqual([2, 3].map((q) => totalDe(999, q, { tipo: 'porcento', porcento: 10, minimo: 3 })), [1998, 2697]);
  assert.equal(totalDe(1000, 2, { tipo: 'preco', valor: 790 }), 1580); assert.equal(totalDe(500, 3, { tipo: 'pacote', leve: 3, valor: 2500 }), 1500, 'nunca fica mais caro'); assert.equal(totalDe(1000, 2, null), 2000);
  assert.equal(falta(leve, 2).texto, 'Leve mais 1 e 1 sai de graça'); assert.equal(falta(leve, 3), null);
});

test('cada tipo aparece no site e é cobrado no pedido', async () => {
  const { preco } = await acha(A);
  for (const [d, qtd, certo] of [[{ tipo: 'leve', leve: 3, pague: 2 }, 3, preco * 2], [{ tipo: 'pacote', leve: 2, valor: preco + 100 }, 2, preco + 100], [{ tipo: 'porcento', porcento: 10 }, 1, Math.round(preco * .9)], [{ tipo: 'preco', valor: 990 }, 2, 1980]]) {
    const x = await criar(d); assert.equal((await acha(A)).desconto.tipo, d.tipo); assert.equal(await total(qtd), certo, d.tipo);
    await t.dono('POST', `/descontos/${x.id}/ligar`, { ativo: false }); assert.equal((await acha(A)).desconto, undefined, 'pausado some'); assert.equal(await total(qtd), preco * qtd);
    await t.dono('POST', `/descontos/${x.id}/ligar`, { ativo: true }); assert.equal(await total(qtd), certo); await tirar(x); assert.equal((await acha(A)).desconto, undefined);
  }
});

test('desconto que o navegador inventa é ignorado', async () => {
  const { preco } = await acha(A);
  assert.equal((await t.dono('POST', '/pedidos', { ...pedido, itens: [{ slug: A, qtd: 1, preco: 1, desconto: 9999, oferta: 'x' }] })).json.estimado, preco);
});

test('recusa regra errada, receita e produto em dois descontos', async () => {
  const { preco } = await acha(A), rec = (await t.chamar('GET', '/api/loja')).json.produtos.find((p) => p.receita).slug, x = await criar({ tipo: 'porcento', porcento: 10 });
  for (const [d, campo] of [[{ tipo: 'gratis' }, 'tipo'], [{ tipo: 'leve', leve: 3, pague: 3 }, 'pague'], [{ tipo: 'leve', leve: 1, pague: 1 }, 'leve'], [{ tipo: 'porcento', porcento: 100 }, 'porcento'], [{ tipo: 'porcento', porcento: 10, produtos: [] }, 'produtos'], [{ tipo: 'porcento', porcento: 10, produtos: [rec] }, 'produtos'], [{ tipo: 'porcento', porcento: 10, produtos: [A] }, 'produtos'], [{ tipo: 'porcento', porcento: 10, fim: 5 }, 'fim'], [{ tipo: 'preco', valor: 100, produtos: [A, B] }, 'produtos']]) assert.equal((await t.dono('POST', '/descontos', { produtos: [B], ...d })).json.campo, campo, JSON.stringify(d));
  await tirar(x); assert.equal((await t.dono('POST', '/descontos', { tipo: 'preco', valor: preco, produtos: [A] })).json.campo, 'valor', 'não pode ser igual ao preço');
});

test('começa e termina pela data', async () => {
  const dia = 86_400_000, agora = Date.now(), { preco } = await acha(B), x = await criar({ tipo: 'porcento', porcento: 10, produtos: [B], inicio: agora + dia, fim: agora + 2 * dia });
  assert.equal(x.situacao, 'agendado'); assert.equal(await total(1, B), preco); await tirar(x);
});

test('total que mudou com a sacola aberta pede nova conferência', async () => {
  const { preco } = await acha(A), corpo = { ...pedido, itens: [{ slug: A, qtd: 1 }] };
  assert.equal((await t.chamar('POST', '/api/pedidos', { ...corpo, visto: preco - 100 })).status, 409); assert.equal((await t.chamar('POST', '/api/pedidos', { ...corpo, visto: preco })).status, 201);
});

test('aceitar pedido com desconto mantém o total que o cliente viu', async () => {
  const { preco } = await acha(A), x = await criar({ tipo: 'leve', leve: 3, pague: 2 }), p = (await t.dono('POST', '/pedidos', { ...pedido, tipo: 'retirada', itens: [{ slug: A, qtd: 3 }] })).json; await tirar(x);
  const r = (await t.equipe('POST', `/pedidos/${p.id}/orcamento`, { versao: p.versao, itens: [{ preco }], taxa: 0, minutos: 30 })).json; assert.equal(r.total, preco * 2, 'vale mesmo se o desconto acabou depois'); assert.equal(r.status, 'separando');
});
