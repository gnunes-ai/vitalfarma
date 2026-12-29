// O que a auditoria pediu para provar: pedido único, link protegido, receita e bairros
import test from 'node:test';
import assert from 'node:assert/strict';
import { pedido, subir } from './ajuda.mjs';

const t = subir(), A = 'dorflex-36', com = { ...pedido, itens: [{ slug: A, qtd: 1 }] };
const pedir = async (corpo = com) => { const r = await t.chamar('POST', '/api/pedidos', corpo); assert.ok(r.status < 300, r.texto); return { ...r.json, status: r.status, p: t.banco.porToken(r.json.token) }; };
const receita = async () => (await t.chamar('GET', '/api/loja')).json.produtos.find((p) => p.receita);

test('dois toques no botão viram um pedido só, até ao mesmo tempo', async () => {
  const chave = 'k'.repeat(24), antes = t.banco.db.prepare('SELECT count(*) AS n FROM pedidos').get().n;
  const r = await Promise.all([1, 2, 3].map(() => pedir({ ...com, chave })));
  assert.equal(new Set(r.map((x) => x.token)).size, 1); assert.equal(t.banco.db.prepare('SELECT count(*) AS n FROM pedidos').get().n, antes + 1);
  assert.notEqual((await pedir({ ...com, chave: 'z'.repeat(24) })).token, r[0].token);
});

test('quem só tem o link vê o andamento, sem itens, valores nem nome', async () => {
  const { token, acesso, p } = await pedir(), url = `/api/pedidos/${token}`, r = await t.chamar('GET', url);
  assert.equal(r.json.protegido, true); for (const s of ['Dorflex', 'Cliente', 'Rua de Teste', String(p.estimado)]) assert.ok(!r.texto.includes(s), s);
  assert.match((await t.chamar('GET', url, undefined, { 'x-acesso': acesso })).texto, /Dorflex/);
  const outro = await pedir(); assert.equal((await t.chamar('GET', url, undefined, { 'x-acesso': outro.acesso })).json.protegido, true, 'o acesso de um pedido não abre outro');
  assert.equal((await t.chamar('POST', url + '/cancelar', {}, { 'x-acesso': outro.acesso })).status, 403);
});

test('final do telefone abre o pedido, com limite de tentativas e prazo', async () => {
  const { token, p } = await pedir(), abrir = (final) => t.chamar('POST', `/api/pedidos/${token}/abrir`, { final });
  assert.notEqual((await abrir('9999')).status, 200); const ok = await abrir('0000'); assert.equal(ok.status, 200); assert.equal(ok.json.pedido.itens.length, 1);
  const alvo = await pedir(), chutes = []; for (let i = 0; i < 7; i++) chutes.push((await t.chamar('POST', `/api/pedidos/${alvo.token}/abrir`, { final: String(1000 + i) })).status);
  assert.equal(chutes.at(-1), 429); assert.equal((await t.chamar('POST', `/api/pedidos/${alvo.token}/abrir`, { final: '0000' })).status, 429, 'nem o certo passa depois do limite');
  t.banco.passar(p, 'cancelado', 'balcao'); t.banco.db.prepare('UPDATE pedidos SET atualizado = ? WHERE id = ?').run(Date.now() - 8 * 86_400_000, p.id); assert.equal((await abrir('0000')).status, 410, 'expira sete dias depois do fim');
});

test('trocar o link derruba o antigo e o acesso dele', async () => {
  const { token, acesso, p } = await pedir(), novo = (await t.equipe('POST', `/pedidos/${p.id}/link`, { versao: p.versao })).json;
  assert.notEqual(novo.token, token); assert.equal((await t.chamar('GET', `/api/pedidos/${token}`)).status, 404);
  assert.equal((await t.chamar('GET', `/api/pedidos/${novo.token}`, undefined, { 'x-acesso': acesso })).json.protegido, true);
});

test('receita: só quem tem CRF decide, e pendente ou recusada não passa', async () => {
  const r = await receita(); let p = (await t.equipe('POST', '/pedidos', { ...pedido, itens: [{ slug: r.slug, qtd: 1 }] })).json;
  const aceitar = () => t.equipe('POST', `/pedidos/${p.id}/orcamento`, { versao: p.versao, itens: [{ preco: r.preco }], taxa: 0, minutos: 30 });
  for (const quem of ['equipe', 'dono']) assert.equal((await t[quem]('POST', `/pedidos/${p.id}/receita`, { versao: p.versao, resultado: 'conferida' })).status, 403, quem);
  for (const resultado of ['pendente', 'recusada']) {
    assert.equal((await t.farmacia('POST', `/pedidos/${p.id}/receita`, { versao: p.versao, resultado, nota: '' })).status, 422, 'precisa do motivo');
    p = (await t.farmacia('POST', `/pedidos/${p.id}/receita`, { versao: p.versao, resultado, nota: 'Falta a data.' })).json; assert.equal((await aceitar()).status, 422, resultado);
  }
  p = (await t.farmacia('POST', `/pedidos/${p.id}/receita`, { versao: p.versao, resultado: 'conferida', nota: '' })).json;
  assert.equal(p.conferencia.crf, 'RS 00000'); assert.equal((await aceitar()).status, 200);
});

test('remédio com receita escrito à mão segue a mesma regra', async () => {
  const r = await receita(), nome = r.nome.split(' ')[0]; assert.equal((await pedir({ ...pedido, itens: [{ nome, qtd: 1 }] })).p.receita, true, nome);
  let p = (await pedir({ ...pedido, itens: [{ nome: 'Pomada da receita da vovó', qtd: 1 }] })).p; const url = `/pedidos/${p.id}`;
  assert.equal((await t.equipe('POST', url + '/orcamento', { versao: p.versao, itens: [{ preco: 900 }], minutos: 30 })).json.campo, 'triagem');
  p = (await t.equipe('POST', url + '/triagem', { versao: p.versao, receita: true })).json; assert.equal(p.receita, true);
  assert.equal((await t.equipe('POST', url + '/orcamento', { versao: p.versao, itens: [{ preco: 900 }], minutos: 30 })).json.campo, 'receita');
});

test('bairros do painel: taxa conhecida, fora da área e lista vazia', async () => {
  const em = (bairro, mais = {}) => ({ ...com, endereco: { ...pedido.endereco, bairro }, ...mais }), salvar = (bairros) => t.dono('POST', '/ajustes', { faixa: '', horario: '', bairros });
  assert.equal((await pedir()).p.taxaPrevista, null, 'sem lista, a taxa fica a confirmar, nunca grátis');
  assert.equal((await salvar([{ nome: 'Vila Nova', taxa: 0 }, { nome: 'Ipanema', taxa: 700 }])).status, 200);
  assert.equal((await pedir(em('ipanema'))).p.taxaPrevista, 700); assert.equal((await pedir(em('Vila Nova'))).p.taxaPrevista, 0);
  assert.equal((await t.chamar('POST', '/api/pedidos', em('Restinga'))).json.campo, 'bairro');
  assert.equal((await t.chamar('POST', '/api/pedidos', em('Ipanema', { vistoTaxa: 0 }))).status, 409, 'a taxa mudou com a página aberta');
  const p = (await pedir(em('Ipanema'))).p, preco = p.itens[0].preco, x = (await t.equipe('POST', `/pedidos/${p.id}/orcamento`, { versao: p.versao, itens: [{ preco }], taxa: 700, minutos: 30 })).json;
  assert.equal(x.status, 'separando', 'a taxa que o cliente já viu não pede nova aprovação'); assert.equal(x.total, preco + 700); await salvar([]);
});

test('troco menor que o total é recusado', async () => {
  assert.equal((await t.chamar('POST', '/api/pedidos', { ...com, pagamento: 'dinheiro', troco: 100 })).json.campo, 'troco');
});

test('encerrados do dia: quadro mais arquivados fecha com o total', async () => {
  for (let i = 0; i < 3; i++) t.banco.passar((await pedir()).p, 'cancelado', 'balcao');
  const conta = async () => { const d = (await t.dono('GET', '')).json; return d.pedidos.filter((p) => ['entregue', 'cancelado'].includes(p.status)).length + d.hoje.arquivados; }, antes = await conta();
  await t.dono('POST', '/arquivar', {}); assert.equal(await conta(), antes); assert.ok(antes >= 3);
});

test('rascunho não existe para o site, e remédio sem princípio ativo não é publicado', async () => {
  const novo = { nome: 'Item em Rascunho', marca: 'M', detalhe: '1 un', corredor: 'pele', preco: 500, publicado: false }, p = (await t.dono('POST', '/produtos', novo)).json;
  const tem = async () => (await t.chamar('GET', '/api/loja')).json.produtos.some((x) => x.slug === p.slug); assert.equal(await tem(), false); assert.equal((await t.chamar('GET', '/produto/' + p.slug)).status, 404);
  assert.equal((await t.chamar('POST', '/api/pedidos', { ...pedido, itens: [{ slug: p.slug, qtd: 1 }] })).status, 422);
  await t.dono('POST', '/produtos/' + p.slug, { ...novo, versao: p.versao, publicado: true }); assert.equal(await tem(), true);
  assert.equal((await t.dono('POST', '/produtos', { ...novo, nome: 'Remédio', corredor: 'remedios', publicado: true })).json.campo, 'ativo');
});

test('faixa com data só aparece no período', async () => {
  const dia = 86_400_000, salvar = (faixaDe, faixaAte) => t.dono('POST', '/ajustes', { faixa: 'Aviso com data', horario: '', faixaDe, faixaAte, bairros: [] }), ve = async () => (await t.chamar('GET', '/')).texto.includes('Aviso com data');
  await salvar(t.agora + dia, t.agora + 2 * dia); assert.equal(await ve(), false); await salvar(t.agora - dia, t.agora + dia); assert.equal(await ve(), true); assert.notEqual((await salvar(t.agora, t.agora - dia)).status, 200); await t.dono('POST', '/ajustes', { faixa: '', horario: '', bairros: [] });
});

test('senha criada pelo dono é provisória até a pessoa trocar', async () => {
  await t.dono('POST', '/contas', { nome: 'Nova Pessoa', usuario: 'novapessoa', senha: 'sol-de-inverno-bom', papel: 'equipe' });
  const eu = t.como((await t.entrar('novapessoa', 'sol-de-inverno-bom')).cookie); assert.equal((await eu('GET', '')).json.trocarSenha, true);
  assert.equal((await eu('POST', '/senha', { atual: 'sol-de-inverno-bom', nova: 'chuva-de-verao-forte' })).status, 200); assert.equal((await eu('GET', '')).json.trocarSenha, false);
});

test('repetir copia itens de quem tem acesso, e contato só no aparelho que pediu', async () => {
  const { token, acesso, p } = await pedir(), url = `/api/pedidos/${token}`, ver = (a) => t.chamar('GET', url + '/repetir', undefined, a ? { 'x-acesso': a } : {});
  assert.equal((await ver()).status, 403); assert.equal((await ver('v.' + acesso)).status, 403);
  const dono = (await ver(acesso)).json; assert.equal(dono.itens[0].slug, 'dorflex-36'); assert.equal(dono.dados.telefone, p.telefone); assert.equal(dono.dados.rua, p.endereco.rua);
  const visita = (await t.chamar('POST', url + '/abrir', { final: p.telefone.slice(-4) })).json.acesso, copia = await ver(visita);
  assert.equal(copia.status, 200); assert.equal(copia.json.itens.length, p.itens.length); assert.equal(copia.json.dados, null); assert.doesNotMatch(copia.texto, new RegExp(p.telefone));
  assert.equal((await t.chamar('GET', url, undefined, { 'x-acesso': visita })).json.itens.length, p.itens.length, 'a visita continua vendo e aprovando');
  const outro = await pedir(); assert.equal((await ver(outro.acesso)).status, 403);
});
