// Revisão 04, G04: o atalho do resumo promete exatamente o que o histórico abre
import test from 'node:test'; import assert from 'node:assert/strict';
import { atalhoDeVendas, contar, filtrar } from '../public/js/historico.js'; import { subir } from './ajuda.mjs';
const t = subir(), criar = (ok, nao) => [...Array.from({ length: ok }, (_, i) => ({ codigo: `VF-A${i}`, nome: 'Ana Fictícia', telefone: '51900000000', itens: ['1 × Soro'], status: 'entregue', total: 1000 + i })), ...Array.from({ length: nao }, (_, i) => ({ codigo: `VF-C${i}`, nome: 'Caio Fictício', telefone: null, itens: ['1 × Algodão'], status: 'cancelado', total: 500 }))];

test('G04: zero, um e vários concluídos, com e sem cancelados', () => {
  for (const [ok, nao, texto] of [[0, 0, null], [0, 3, 'Ver histórico do período'], [1, 0, 'Ver a venda concluída'], [1, 2, 'Ver a venda concluída'], [46, 0, 'Ver as 46 vendas concluídas'], [46, 3, 'Ver as 46 vendas concluídas']]) {
    const a = atalhoDeVendas(ok, nao), l = criar(ok, nao); assert.equal(a?.texto ?? null, texto); if (!a) continue;
    const vista = filtrar(l, a); assert.equal(vista.length, ok || nao); if (ok) assert.deepEqual(contar(vista), { ...contar(l), cancelados: 0 });
  }
});
test('G04: busca e situação se somam, sem acento e sem mudar a lista original', () => {
  const l = criar(2, 2); assert.equal(filtrar(l, { q: 'ficticio' }).length, 2); assert.equal(filtrar(l, { q: 'ficticio', so: 'entregue' }).length, 0); assert.equal(filtrar(l, { q: 'algodao', so: 'cancelado' }).length, 2); assert.equal(filtrar(l).length, 4); assert.equal(l.length, 4);
});
test('G04: a lista filtrada tem a quantidade e a soma do resumo, no servidor de verdade', async () => {
  const passo = async (p, acao, corpo) => { const r = await t.equipe('POST', `/pedidos/${p.id}/${acao}`, { versao: p.versao, ...corpo }); assert.equal(r.status, 200, r.texto); return r.json; };
  const novo = async () => (await t.equipe('POST', '/pedidos', { tipo: 'retirada', nome: 'Cliente Fictício', telefone: '51999990000', itens: [{ slug: 'dorflex-36', qtd: 1 }] })).json;
  for (let i = 0; i < 2; i++) { let p = await novo(); p = await passo(p, 'orcamento', { itens: [{ preco: p.itens[0].preco }], minutos: 30 }); p = await passo(p, 'passar', { para: 'pronto' }); await passo(p, 'passar', { para: 'entregue' }); }
  await passo(await novo(), 'passar', { para: 'cancelado' });
  const { json: h } = await t.dono('GET', '/historico?dias=7'), { json: r } = await t.dono('GET', '/resumo?periodo=7'), a = atalhoDeVendas(r.pedidos, r.cancelados), c = contar(filtrar(h.pedidos, a));
  assert.equal(h.pedidos.length, 3); assert.equal(r.pedidos, 2); assert.deepEqual(c, { concluidos: 2, cancelados: 0, vendido: r.vendido }); assert.ok(r.vendido > 0);
});
