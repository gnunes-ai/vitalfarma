import test from 'node:test';
import assert from 'node:assert/strict';
import { podePassar, validarPedido, validarOrcamento, normalizarTelefone, ErroDeDados } from '../src/regras.mjs';

const base = { itens: [{ nome: 'Fralda M', qtd: 2 }], tipo: 'retirada', nome: 'Cliente Teste', telefone: '(51) 99999-0000' };

test('aceita retirada sem endereço e entrega só com endereço', () => {
  assert.equal(validarPedido(base).endereco, null);
  assert.throws(() => validarPedido({ ...base, tipo: 'entrega' }), (e) => e instanceof ErroDeDados && e.campo === 'rua');
  const p = validarPedido({ ...base, tipo: 'entrega', endereco: { rua: 'Rua São João', numero: '10', bairro: 'Vila Nova' } });
  assert.equal(p.endereco.rua, 'Rua São João');
  assert.equal(p.endereco.cidade, 'Porto Alegre');
});

test('recusa itens vazios, quantidades erradas e pedidos enormes', () => {
  for (const itens of [[], null, [{ nome: 'x' }], [{ nome: 'Item', qtd: 0 }], [{ nome: 'Item', qtd: 1.5 }], [{ nome: 'a'.repeat(121) }], Array(31).fill({ nome: 'Item' })]) {
    assert.throws(() => validarPedido({ ...base, itens }), ErroDeDados);
  }
});

test('não inventa preferência de pagamento nem troco', () => {
  assert.equal(validarPedido(base).pagamento, null);
  assert.equal(validarPedido({ ...base, pagamento: 'pix', troco: 5000 }).troco, null);
  assert.equal(validarPedido({ ...base, pagamento: 'dinheiro', troco: 5000 }).troco, 5000);
  assert.throws(() => validarPedido({ ...base, pagamento: 'cheque' }), ErroDeDados);
});

test('telefone aceita celular, fixo e +55', () => {
  assert.equal(normalizarTelefone('+55 (51) 99999-0000'), '51999990000');
  assert.equal(normalizarTelefone('51 3241-5000'), '5132415000');
  for (const t of ['', '999990000', '51 8999-000', '00 99999-0000']) assert.throws(() => normalizarTelefone(t), ErroDeDados);
});

test('remove caracteres invisíveis do texto', () => {
  assert.equal(validarPedido({ ...base, nome: 'Ana\u202e \n Souza' }).nome, 'Ana Souza');
});

test('orçamento soma em centavos e ignora itens em falta', () => {
  const pedido = { tipo: 'entrega', triagem: { receita: false }, itens: [{ nome: 'A', qtd: 3 }, { nome: 'B', qtd: 1 }] };
  assert.throws(() => validarOrcamento({ ...pedido, triagem: undefined }, { itens: [{ preco: 1 }, { preco: 1 }], minutos: 40 }), (e) => e.campo === 'triagem');
  assert.throws(() => validarOrcamento({ ...pedido, tipo: 'retirada' }, { itens: [{ preco: 1 }, { preco: 1 }], taxa: 500, minutos: 40 }), (e) => e.campo === 'taxa');
  const o = validarOrcamento(pedido, { itens: [{ preco: 1099 }, { falta: true }], taxa: 500, minutos: 40 });
  assert.equal(o.total, 3 * 1099 + 500);
  assert.throws(() => validarOrcamento(pedido, { itens: [{ falta: true }, { falta: true }], minutos: 40 }), ErroDeDados);
  assert.throws(() => validarOrcamento(pedido, { itens: [{ preco: 0 }, { preco: 100 }], minutos: 40 }), ErroDeDados);
});

test('cada pessoa só faz a sua parte', () => {
  const entrega = (status) => ({ status, tipo: 'entrega' });
  assert.ok(podePassar(entrega('aguardando'), 'separando', 'cliente'));
  assert.ok(!podePassar(entrega('novo'), 'separando', 'cliente'));
  assert.ok(!podePassar(entrega('separando'), 'cancelado', 'cliente'));
  assert.ok(podePassar(entrega('separando'), 'caminho', 'entregador'));
  assert.ok(!podePassar(entrega('separando'), 'entregue', 'entregador'));
  assert.ok(!podePassar(entrega('caminho'), 'cancelado', 'entregador'));
  assert.ok(!podePassar(entrega('separando'), 'pronto', 'balcao'));
  assert.ok(!podePassar({ status: 'separando', tipo: 'retirada' }, 'caminho', 'balcao'));
  assert.ok(!podePassar(entrega('novo'), 'toString', 'balcao'));
});
