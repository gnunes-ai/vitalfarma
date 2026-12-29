import test from 'node:test';
import assert from 'node:assert/strict';
import { COLUNAS, linhasDaPlanilha, textoDaPlanilha } from '../public/js/planilha.js';
import { pedido, subir } from './ajuda.mjs';

const base = { codigo: 'AB12', criado: Date.UTC(2026, 11, 28, 2, 30), em: Date.UTC(2026, 11, 28, 3, 5), status: 'entregue', tipo: 'entrega', unidades: 3, pagamento: 'pix', total: 12345 };
test('A planilha soma o mesmo que o resumo: centavos exatos e cancelado fora do vendido', () => {
  const l = linhasDaPlanilha([base, { ...base, total: 5, tipo: 'retirada', pagamento: 'combinar' }, { ...base, status: 'cancelado', total: 9900 }]), n = (v) => Math.round(Number(v.replace(',', '.')) * 100), v = COLUNAS.indexOf('Total vendido');
  assert.equal(l.slice(1).reduce((s, x) => s + n(x[v]), 0), 12350); assert.equal(l[2][v], '0,05'); assert.deepEqual(l[3].slice(v), ['0,00', '99,00']); assert.equal(l[3][3], 'Cancelado');
});
test('A planilha usa o horário da farmácia, inclusive na virada do dia', () => {
  const [, l] = linhasDaPlanilha([base]); assert.equal(l[1], '27/12/2026 23:30'); assert.equal(l[2], '28/12/2026 00:05');
});
test('A planilha não leva nome, telefone nem itens, e pedido com dados apagados mantém o valor', () => {
  const t = textoDaPlanilha([{ ...base, anonimo: true, nome: 'Maria', telefone: '51999', itens: ['Losartana'] }]); assert.doesNotMatch(t, /Maria|51999|Losartana/); assert.match(t, /"123,45"/);
});
test('Texto que parece fórmula não vira fórmula no Excel', () => { assert.match(textoDaPlanilha([{ ...base, codigo: '=1+1' }]), /"'=1\+1"/); });

const t = subir();
const pelo = async (corpo) => { const { json: { token, acesso } } = await t.chamar('POST', '/api/pedidos', corpo), eu = { 'x-acesso': acesso }; return { p: (await t.equipe('GET', '/painel')).json?.pedidos?.find((x) => x.token === token) ?? (await t.chamar('GET', '/api/painel', undefined, { cookie: t.cookies.equipe })).json.pedidos.find((x) => x.token === token), token, eu }; };
const faz = async (p, acao, corpo = {}) => { const r = await t.equipe('POST', `/pedidos/${p.id}/${acao}`, { versao: p.versao, ...corpo }); assert.equal(r.status, 200, r.texto); return r.json; };

test('Item em falta depois de aprovado: o total muda e o cliente aprova outra vez', async () => {
  const c = await pelo(pedido), aprovar = (x) => t.chamar('POST', `/api/pedidos/${c.token}/aprovar`, { total: x.total, versao: x.versao }, c.eu);
  let p = await faz(c.p, 'triagem', { receita: false }); p = await faz(p, 'orcamento', { itens: [{ preco: 1000 }, { preco: 2000 }], taxa: 0, minutos: 30 }); assert.equal(p.total, 4000); const antiga = p;
  assert.equal((await aprovar(p)).status, 200); p = { ...p, versao: p.versao + 1 };
  p = await faz(p, 'passar', { para: 'novo' }); p = await faz(p, 'orcamento', { itens: [{ preco: 1000 }, { falta: true }], taxa: 0, minutos: 30 });
  assert.equal(p.status, 'aguardando'); assert.equal(p.total, 2000); assert.equal((await aprovar(antiga)).status, 409, 'a aprovação antiga não vale para o valor novo');
  const r = await aprovar(p); assert.equal(r.status, 200); assert.equal(r.json.status, 'separando');
});

test('Fim do dia: concluir, cancelar e tirar do quadro; resumo, histórico e planilha dão o mesmo', async () => {
  const novo = async () => (await pelo({ ...pedido, itens: [{ slug: 'dorflex-36', qtd: 1 }], tipo: 'retirada', endereco: undefined })).p, ate = async (p) => { p = await faz(p, 'orcamento', { itens: [{ preco: p.itens[0].preco }], minutos: 30 }); for (const para of ['pronto', 'entregue']) p = await faz(p, 'passar', { para }); return p; };
  const antes = (await t.dono('GET', '/resumo?periodo=hoje')).json, a = await ate(await novo()), b = await ate(await novo()), x = await faz(await novo(), 'passar', { para: 'cancelado' }); assert.equal(x.status, 'cancelado');
  assert.equal((await t.equipe('POST', '/arquivar', {})).status, 200);
  const r = (await t.dono('GET', '/resumo?periodo=hoje')).json; assert.equal(r.vendido - antes.vendido, a.total + b.total); assert.equal(r.cancelados - antes.cancelados, 1);
  const linhas = linhasDaPlanilha((await t.dono('GET', '/historico?dias=1&tudo=1')).json.pedidos).slice(1), v = COLUNAS.indexOf('Total vendido');
  assert.equal(linhas.reduce((s, l) => s + Math.round(Number(l[v].replace(',', '.')) * 100), 0), r.vendido); assert.equal(linhas.length, r.pedidos + r.cancelados);
});

test('Preço aumentado, desfeito e reenviado igual: continua precisando da aprovação do cliente', async () => {
  const c = await pelo({ ...pedido, itens: [{ slug: 'dorflex-36', qtd: 1 }], tipo: 'retirada', endereco: undefined }), alto = c.p.itens[0].preco + 500;
  let p = await faz(c.p, 'orcamento', { itens: [{ preco: alto }], minutos: 30 }); assert.equal(p.status, 'aguardando');
  p = await faz(p, 'passar', { para: 'novo' }); p = await faz(p, 'orcamento', { itens: [{ preco: alto }], minutos: 30 }); assert.equal(p.status, 'aguardando', 'o cliente nunca viu este valor');
  p = await faz(p, 'passar', { para: 'novo' }); p = await faz(p, 'orcamento', { itens: [{ preco: c.p.itens[0].preco }], minutos: 30 }); assert.equal(p.total, c.p.itens[0].preco);
});
