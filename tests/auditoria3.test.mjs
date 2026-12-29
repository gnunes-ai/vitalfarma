// Um teste por achado da auditoria de uso real (28/12/2026). O código do achado está no nome.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pedido, subir } from './ajuda.mjs';
const t = subir(); // demonstração, com dono, equipe e farmácia
const criar = async (mais = {}) => (await t.equipe('POST', '/pedidos', { ...pedido, ...mais })).json;
const loja = async () => (await t.chamar('GET', '/api/loja')).json;
const passo = (p, acao, corpo = {}, quem = 'equipe') => t[quem]('POST', `/pedidos/${p.id}/${acao}`, { versao: p.versao, ...corpo });
const itens2 = [{ preco: 1000 }, { preco: 2000 }];

test('B09: taxa em branco não vira grátis quando o bairro não está na lista', async () => {
  let p = await criar(); p = (await passo(p, 'triagem', { receita: false })).json; assert.equal(p.taxaPrevista, null);
  const vazio = await passo(p, 'orcamento', { itens: itens2, minutos: 30 }); assert.equal(vazio.status, 422); assert.equal(vazio.json.campo, 'taxa');
  const sem = (await passo(p, 'orcamento', { itens: itens2, taxa: 0, minutos: 30 })).json; assert.equal(sem.total, 4000); assert.equal(sem.status, 'aguardando', 'o cliente viu "a confirmar": precisa aprovar');
});

test('B09: bairro com taxa conhecida não pergunta e não deixa cair para zero', async () => {
  await t.dono('POST', '/ajustes', { faixa: '', horario: '', bairros: [{ nome: 'Bairro Teste', taxa: 700 }] });
  const p = await criar({ itens: [{ slug: 'dorflex-36', qtd: 1 }], endereco: { ...pedido.endereco, bairro: 'Bairro Teste' } }); assert.equal(p.taxaPrevista, 700);
  const r = (await passo(p, 'orcamento', { itens: [{ preco: p.itens[0].preco }], minutos: 30 })).json; assert.equal(r.total, p.itens[0].preco + 700); assert.equal(r.status, 'separando');
  await t.dono('POST', '/ajustes', { faixa: '', horario: '', bairros: [] });
});

test('B08: cada item escrito tem a própria resposta sobre receita', async () => {
  let p = await criar(); p = (await passo(p, 'triagem', { receita: false, item: 0 })).json; assert.equal(p.itens[0].receita, false); assert.equal(p.itens[1].receita, undefined);
  const falta = await passo(p, 'orcamento', { itens: itens2, taxa: 0, minutos: 30 }); assert.equal(falta.json.campo, 'triagem'); assert.ok(falta.json.erro.includes(p.itens[1].nome), 'diz qual item falta');
  p = (await passo(p, 'triagem', { receita: true, item: 1 })).json; assert.equal(p.receita, true);
  assert.equal((await passo(p, 'orcamento', { itens: itens2, taxa: 0, minutos: 30 })).json.campo, 'receita');
  assert.equal((await passo(p, 'triagem', { receita: true, item: 99 })).status, 409);
});

test('B08: pedido por telefone já leva a resposta de cada item; pelo site ela é ignorada', async () => {
  const itens = [{ nome: 'Pomada escrita', qtd: 1, receita: true }, { nome: 'Algodão escrito', qtd: 1, receita: false }], p = await criar({ itens }); assert.deepEqual(p.itens.map((i) => i.receita), [true, false]); assert.equal(p.receita, true);
  const r = (await t.chamar('POST', '/api/pedidos', { ...pedido, itens })).json, q = t.banco.porToken(r.token); assert.deepEqual(q.itens.map((i) => i.receita), [undefined, undefined], 'o cliente não decide isso');
});

test('F01: a conferência diz a quais itens vale e cai quando um item muda', async () => {
  const rx = (await loja()).produtos.find((p) => p.receita); let p = await criar({ itens: [{ slug: rx.slug, qtd: 2 }, { slug: 'dorflex-36', qtd: 1 }, { nome: 'Remédio escrito à mão', qtd: 1 }] });
  p = (await passo(p, 'receita', { resultado: 'conferida', nota: '' }, 'farmacia')).json; assert.deepEqual(p.conferencia.alcance, [`2 × ${rx.nome}, ${rx.detalhe}`]);
  p = (await passo(p, 'triagem', { receita: true, item: 2 })).json; assert.equal(p.conferencia, undefined, 'entrou outro remédio com receita: confere de novo');
  p = (await passo(p, 'receita', { resultado: 'conferida', nota: '' }, 'farmacia')).json; assert.equal(p.conferencia.alcance.length, 2);
});

test('F02 e G11: só quem tem CRF decide; qualquer pessoa da equipe anota que orientou o cliente', async () => {
  const rx = (await loja()).produtos.find((p) => p.receita); let p = await criar({ itens: [{ slug: rx.slug, qtd: 1 }] });
  for (const quem of ['equipe', 'dono']) assert.equal((await passo(p, 'receita', { resultado: 'conferida', nota: '' }, quem)).status, 403, quem);
  assert.equal((await passo(p, 'orientado')).status, 409, 'não há pendência ainda'); assert.equal((await passo(p, 'receita', { resultado: 'pendente', nota: '' }, 'farmacia')).status, 422, 'pendência pede motivo');
  p = (await passo(p, 'receita', { resultado: 'pendente', nota: 'Falta a data' }, 'farmacia')).json; p = (await passo(p, 'orientado')).json; assert.equal(p.conferencia.orientado.quem, 'Balcão'); assert.equal(p.conferencia.resultado, 'pendente');
  const rua = JSON.stringify((await t.chamar('GET', `/api/entrega/${p.tokenEntrega}`)).json); assert.ok(!rua.includes('Falta a data') && !rua.includes(rx.nome));
});

test('B02: a segunda tela com a versão antiga não grava nada', async () => {
  const p = await criar({ tipo: 'retirada', itens: [{ slug: 'dorflex-36', qtd: 1 }] }), corpo = { itens: [{ preco: p.itens[0].preco }], minutos: 30 };
  const [a, b] = await Promise.all([passo(p, 'orcamento', corpo), passo(p, 'passar', { para: 'cancelado' }, 'dono')]); assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  const fim = t.banco.porId(p.id); assert.equal(fim.eventos.length, 2); assert.ok(['Balcão', 'Dono'].includes(fim.eventos[1].quem), 'fica escrito quem fez');
});

test('G08: dois donos no mesmo produto; quem salva por último precisa ver o valor atual, e dá para voltar', async () => {
  const antes = (await t.dono('GET', '/produtos')).json.produtos.find((p) => p.slug === 'dorflex-36'), um = await t.dono('POST', '/produtos/dorflex-36', { ...antes, preco: 2500 }); assert.equal(um.status, 200);
  assert.equal((await t.dono('POST', '/produtos/dorflex-36', { ...antes, preco: 100 })).status, 409); assert.equal((await loja()).produtos.find((p) => p.slug === 'dorflex-36').preco, 2500);
  const { versoes } = (await t.dono('GET', '/produtos/dorflex-36/versoes')).json; assert.equal(versoes[0].dados.preco, antes.preco); assert.equal(versoes[0].quem, 'Dono'); assert.equal((await t.equipe('GET', '/produtos/dorflex-36/versoes')).status, 403);
  assert.equal((await t.dono('POST', '/produtos/dorflex-36', { ...versoes[0].dados, versao: um.json.versao })).json.preco, antes.preco);
  assert.match((await t.dono('GET', '/contas')).json.registros.map((r) => r.acao).join('\n'), /preço de R\$\s*25,00 para/, 'registro com antes e depois');
});

test('G02 e D04: excluir pede motivo; apagar só os dados mantém o valor nas contas', async () => {
  const fim = async () => { let p = await criar({ tipo: 'retirada', itens: [{ slug: 'dorflex-36', qtd: 1 }] }); p = (await passo(p, 'orcamento', { itens: [{ preco: p.itens[0].preco }], minutos: 30 })).json; p = (await passo(p, 'passar', { para: 'pronto' })).json; return (await passo(p, 'passar', { para: 'entregue' })).json; };
  const a = await fim(), vendido = async () => (await t.dono('GET', '/resumo?periodo=hoje')).json.vendido, era = await vendido();
  assert.equal((await t.dono('POST', '/historico/excluir', { ids: [a.id] })).json.campo, 'motivo'); assert.equal((await t.equipe('POST', '/historico/apagar-dados', { ids: [a.id] })).status, 403);
  assert.equal((await t.dono('POST', '/historico/apagar-dados', { ids: [a.id] })).json.apagados, 1); assert.equal(await vendido(), era); assert.equal((await t.chamar('GET', `/api/pedidos/${a.token}`)).status, 404);
  const linha = (await t.dono('GET', '/historico?dias=1')).json.pedidos.find((p) => p.id === a.id); assert.equal(linha.nome, 'Dados apagados'); assert.equal(linha.telefone, undefined);
  await t.dono('POST', '/historico/excluir', { ids: [a.id], motivo: 'teste' }); assert.equal(await vendido(), era - a.total);
});

test('G06: a soma do histórico é igual ao resumo do mesmo período, com cancelado fora e arquivado dentro', async () => {
  await t.equipe('POST', '/arquivar', {}); for (const [p, d] of [['hoje', 1], ['7', 7], ['30', 30]]) { const r = (await t.dono('GET', `/resumo?periodo=${p}`)).json, h = (await t.dono('GET', `/historico?dias=${d}`)).json.pedidos, ok = h.filter((x) => x.status === 'entregue'); assert.equal(ok.reduce((s, x) => s + x.total, 0), r.vendido, p); assert.equal(ok.length, r.pedidos); assert.equal(h.length - ok.length, r.cancelados); }
});

test('G11: liberar CRF exige confirmação e guarda quem conferiu; retirar vale na hora', async () => {
  const nova = { nome: 'Pessoa Teste', usuario: 'pessoateste', senha: 'sol-de-inverno-bom', papel: 'equipe', crf: 'RS 99999' };
  assert.equal((await t.dono('POST', '/contas', nova)).json.campo, 'crfConferido'); const c = (await t.dono('POST', '/contas', { ...nova, crfConferido: true })).json; assert.equal(c.crfPor, 'Dono'); assert.ok(c.crfEm);
  const s = (await t.dono('POST', `/contas/${c.id}`, { crf: '' })).json; assert.equal(s.crf, ''); assert.equal(s.crfPor, ''); assert.match((await t.dono('GET', '/contas')).json.registros[0].acao, /habilitação RS 99999 retirada/);
});

test('D02: trocar o link do entregador derruba o antigo, e o concluído não mostra endereço', async () => {
  let p = await criar({ itens: [{ slug: 'dorflex-36', qtd: 1 }] }); p = (await passo(p, 'orcamento', { itens: [{ preco: p.itens[0].preco }], taxa: 0, minutos: 30 })).json; p = (await passo(p, 'passar', { para: 'separando' })).json;
  const velho = p.tokenEntrega, dados = (await t.chamar('GET', `/api/entrega/${velho}`)).json; assert.ok(dados.endereco); assert.ok(!JSON.stringify(dados).includes('Dorflex'));
  p = (await passo(p, 'link', { qual: 'entregador' })).json; assert.equal((await t.chamar('GET', `/api/entrega/${velho}`)).status, 404); assert.equal((await t.chamar('GET', `/api/pedidos/${p.token}`)).status, 200, 'o do cliente continua');
  p = (await passo(p, 'passar', { para: 'caminho' })).json; await passo(p, 'passar', { para: 'entregue' }); const fim = (await t.chamar('GET', `/api/entrega/${p.tokenEntrega}`)).json; assert.deepEqual(Object.keys(fim).sort(), ['codigo', 'status', 'tipo']);
});

test('D01: o termo pesquisado não tem por onde chegar ao servidor', async () => {
  const pagina = (await t.chamar('GET', '/')).texto; assert.ok(!/id="q"[^>]*\sname=/.test(pagina) && !/name="q"/.test(pagina));
});
