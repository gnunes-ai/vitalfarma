import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/banco.mjs';
import { abrirContas } from '../src/contas.mjs';
import { CONTAS, pedido, subir } from './ajuda.mjs';

const t = subir();

test('sem entrar, nada do painel responde', async () => {
  for (const c of ['', '/eventos', '/produtos', '/historico', '/resumo', '/descontos', '/contas', '/ajustes']) assert.equal((await t.chamar('GET', '/api/painel' + c)).status, 401, c);
  for (const c of ['/pedidos', '/aberto', '/arquivar', '/senha', '/produtos', '/produtos/dorflex-36/disponivel', '/descontos', '/contas', '/historico/excluir', '/ajustes', '/fotos']) assert.equal((await t.chamar('POST', '/api/painel' + c, {})).status, 401, c);
  assert.equal((await t.chamar('GET', '/api/painel', undefined, { cookie: 'painel=' + 'a'.repeat(43) })).status, 401, 'cookie inventado');
});

test('entrada: precisa de usuário e senha certos, e a resposta não conta qual errou', async () => {
  const erros = [];
  for (const [u, s] of [['dono', 'errada-errada'], ['ninguem', 'chave-de-teste-um'], ['', 'chave-de-teste-um'], [{ a: 1 }, ['x']], ["' OR 1=1 --", 'x'], [undefined, 'chave-de-teste-um']]) { const r = await t.entrar(u, s); assert.equal(r.status, 401); erros.push(r.json.erro); }
  assert.equal(new Set(erros).size, 1);
  const r = await t.entrar('  DONO ', CONTAS[0].senha);
  assert.equal(r.status, 200); assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/); assert.ok(!r.texto.includes('scrypt'));
});

test('funcionário recebe 403 em tudo que é do dono', async () => {
  for (const c of ['/resumo', '/descontos', '/contas', '/ajustes']) assert.equal((await t.equipe('GET', c)).status, 403, c);
  for (const c of ['/produtos', '/produtos/dorflex-36', '/produtos/dorflex-36/excluir', '/produtos/dorflex-36/restaurar', '/descontos', '/descontos/1', '/descontos/1/ligar', '/descontos/1/excluir', '/historico/excluir', '/contas', '/contas/1', '/contas/1/excluir', '/ajustes', '/fotos']) assert.equal((await t.equipe('POST', c, {})).status, 403, c);
  assert.equal((await t.equipe('GET', '')).json.hoje.vendido, undefined, 'não vê o faturamento');
});

test('funcionário faz o trabalho do balcão', async () => {
  let p = (await t.equipe('POST', '/pedidos', pedido)).json;
  p = (await t.equipe('POST', `/pedidos/${p.id}/triagem`, { versao: p.versao, receita: false })).json;
  assert.equal((await t.equipe('POST', `/pedidos/${p.id}/orcamento`, { versao: p.versao, itens: [{ preco: 500 }, { preco: 300 }], taxa: 0, minutos: 30 })).status, 200);
  assert.equal((await t.equipe('POST', '/produtos/dorflex-36/disponivel', { disponivel: true })).status, 200);
  assert.equal((await t.equipe('GET', '/historico')).status, 200);
  assert.ok(JSON.stringify(t.banco.porId(p.id).eventos).includes('Balcão'), 'fica gravado quem fez');
});

test('contas: senha fraca, usuário repetido e papel inventado são recusados', async () => {
  const nova = { nome: 'Pessoa Teste', usuario: 'pessoa@exemplo.com', senha: 'mate-quente-no-parque', papel: 'equipe' };
  for (const senha of ['curta', '1234567890', 'aaaaaaaaaaaa', 'pessoa-2026-x', 'vitalfarma2026']) assert.equal((await t.dono('POST', '/contas', { ...nova, senha })).json.campo, 'senha', senha);
  assert.equal((await t.dono('POST', '/contas', { ...nova, papel: 'admin' })).json.campo, 'papel');
  assert.equal((await t.dono('POST', '/contas', { ...nova, usuario: 'a b' })).json.campo, 'usuario');
  const r = await t.dono('POST', '/contas', nova); assert.equal(r.status, 201); assert.ok(!r.texto.includes('scrypt') && !r.texto.includes('mate'));
  assert.equal((await t.dono('POST', '/contas', { ...nova, usuario: 'PESSOA@exemplo.com' })).json.campo, 'usuario');
  assert.equal((await t.entrar('pessoa@exemplo.com', nova.senha)).status, 200);
});

test('desativar, trocar a senha ou excluir derruba a sessão na hora', async () => {
  const c = { nome: 'Outra Pessoa', usuario: 'outra', senha: 'janela-azul-da-frente', papel: 'equipe' }, { id } = (await t.dono('POST', '/contas', c)).json;
  const abre = async (s) => t.como((await t.entrar('outra', s)).cookie); let eu = await abre(c.senha);
  assert.equal((await eu('GET', '')).status, 200); await t.dono('POST', `/contas/${id}`, { senha: 'porta-verde-dos-fundos' }); assert.equal((await eu('GET', '')).status, 401);
  eu = await abre('porta-verde-dos-fundos'); await t.dono('POST', `/contas/${id}`, { ativa: false }); assert.equal((await eu('GET', '')).status, 401); assert.equal((await t.entrar('outra', 'porta-verde-dos-fundos')).status, 401);
  await t.dono('POST', `/contas/${id}`, { ativa: true, papel: 'dono' }); eu = await abre('porta-verde-dos-fundos'); assert.equal((await eu('GET', '/resumo')).status, 200);
  await t.dono('POST', `/contas/${id}`, { papel: 'equipe' }); assert.equal((await eu('GET', '/resumo')).status, 403, 'perde o poder sem precisar sair');
  await t.dono('POST', `/contas/${id}/excluir`, {}); assert.equal((await eu('GET', '')).status, 401);
});

test('ninguém tranca o painel nem muda a própria senha sem saber a atual', async () => {
  const eu = (await t.dono('GET', '')).json.conta.id;
  for (const corpo of [{ ativa: false }, { papel: 'equipe' }, { senha: 'outra-senha-bem-longa' }]) assert.equal((await t.dono('POST', `/contas/${eu}`, corpo)).status, 422, JSON.stringify(corpo));
  assert.equal((await t.dono('POST', `/contas/${eu}/excluir`, {})).status, 422);
  assert.equal((await t.equipe('POST', '/senha', { atual: 'errada', nova: 'guarda-chuva-amarelo' })).json.campo, 'atual');
  const outra = t.como((await t.entrar('balcao', CONTAS[1].senha)).cookie);
  assert.equal((await t.equipe('POST', '/senha', { atual: CONTAS[1].senha, nova: 'guarda-chuva-amarelo' })).status, 200);
  assert.equal((await t.equipe('GET', '')).status, 200, 'quem trocou continua'); assert.equal((await outra('GET', '')).status, 401, 'os outros aparelhos saem');
});

test('a sessão termina sozinha e sair invalida a chave', async () => {
  const eu = t.como((await t.entrar('dono', CONTAS[0].senha)).cookie); await eu('POST', '/sair', {}); assert.equal((await eu('GET', '')).status, 401);
});

test('conta inicial da equipe excluída não volta quando o servidor reinicia', () => {
  const banco = abrirBanco(':memory:'), a = abrirContas(banco, CONTAS), [dono, balcao] = ['dono', 'equipe'].map((p) => a.lista().find((c) => c.papel === p));
  a.excluir(balcao.id, dono.id); assert.deepEqual(abrirContas(banco, CONTAS).lista().map((c) => c.usuario), ['dono', 'farmaceutico']); banco.fechar();
});

test('a senha fica guardada só em resumo com sal', () => {
  const g = t.banco.db.prepare('SELECT senha FROM contas').all().map((c) => c.senha);
  assert.ok(g.every((s) => /^scrypt\$65536\$8\$2\$/.test(s))); assert.equal(new Set(g).size, g.length);
  assert.ok(!t.banco.db.prepare('SELECT chave FROM sessoes').all().some((s) => t.cookies.dono.includes(s.chave)), 'nem a chave da sessão fica no banco');
});

test('trava depois de muitas tentativas, inclusive ao mesmo tempo', async () => {
  const r = await Promise.all(Array.from({ length: 14 }, () => t.entrar('dono', 'chute-qualquer'))); assert.ok(r.filter((x) => x.status === 429).length >= 4, 'limita');
  assert.equal((await t.entrar('dono', CONTAS[0].senha)).status, 429);
});
