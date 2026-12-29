// Conta de entregador: o que ela faz, o que ela não pode ver e o que acontece quando dois mexem na mesma entrega.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { abrirBanco } from '../src/banco.mjs';
import { abrirContas } from '../src/contas.mjs';
import { escutar, pedido, subir } from './ajuda.mjs';

const t = subir(), SENHA = 'mate-quente-no-parque', rua = {};
const passo = async (p, acao, corpo) => (await t.equipe('POST', `/pedidos/${p.id}/${acao}`, { versao: p.versao, ...corpo })).json;
async function separando(extra = {}) {
  let p = (await t.equipe('POST', '/pedidos', { ...pedido, ...extra })).json; p = await passo(p, 'triagem', { receita: false });
  p = await passo(p, 'orcamento', { itens: [{ preco: 500 }, { preco: 300 }], taxa: p.tipo === 'entrega' ? 700 : 0, minutos: 30 }); return p.status === 'aguardando' ? passo(p, 'passar', { para: 'separando' }) : p;
}
async function motoboy(nome) {
  if (rua[nome]) return rua[nome]; const usuario = `moto.${nome.toLowerCase()}`, conta = await t.dono('POST', '/contas', { nome, usuario, senha: SENHA, papel: 'entrega' }); assert.equal(conta.status, 201, conta.texto);
  const e = await t.entrar(usuario, SENHA); assert.equal(e.status, 200); assert.equal(e.json.conta.papel, 'entrega');
  const f = (m, c = '', b) => t.chamar(m, `/api/entregas${c}`, b, { cookie: e.cookie }); Object.assign(f, { conta: conta.json, cookie: e.cookie, painel: t.como(e.cookie) }); rua[nome] = f; return f;
}
const lista = async (m) => (await m('GET')).json;

test('entregador não entra em nada do painel, nem lendo nem gravando', async () => {
  const m = await motoboy('Ari');
  for (const c of ['', '/eventos', '/produtos', '/historico', '/resumo', '/descontos', '/contas', '/ajustes']) assert.equal((await m.painel('GET', c)).status, 403, c);
  const p = await separando(); for (const c of ['/pedidos', `/pedidos/${p.id}/passar`, `/pedidos/${p.id}/link`, `/pedidos/${p.id}/receita`, '/aberto', '/arquivar', '/produtos', '/produtos/dorflex-36/disponivel', '/contas', '/historico/excluir', '/ajustes', '/fotos']) assert.equal((await m.painel('POST', c, { versao: p.versao, para: 'cancelado', aberto: false, disponivel: false })).status, 403, c);
  assert.equal(t.banco.porId(p.id).status, 'separando');
});

test('a lista de entregas é só de quem tem conta de entregador', async () => {
  assert.equal((await t.chamar('GET', '/api/entregas')).status, 401); assert.equal((await t.chamar('POST', '/api/entregas/1/pegar', {})).status, 401);
  for (const quem of ['equipe', 'dono', 'farmacia']) assert.equal((await t.chamar('GET', '/api/entregas', undefined, { cookie: t.cookies[quem] })).status, 403, quem);
});

test('no balcão ele vê o endereço, mas só recebe nome completo e telefone depois de pegar. Produto, nunca', async () => {
  const m = await motoboy('Ari'), p = await separando({ nome: 'Cliente Sobrenome', obs: 'Tocar o 12' }); let r = await m('GET');
  const ant = r.json.balcao.find((x) => x.id === p.id); assert.equal(ant.rua, 'Rua de Teste'); assert.equal(ant.nome, 'Cliente'); assert.equal(ant.troco, 10000);
  for (const x of ['Soro', 'Algodão', '51999990000', 'Sobrenome', 'Tocar o 12', p.token, p.tokenEntrega]) assert.ok(!r.texto.includes(x), x);
  assert.equal((await m('POST', `/${p.id}/pegar`, {})).status, 200); r = await m('GET'); const com = r.json.comigo.find((x) => x.id === p.id);
  assert.equal(com.telefone, '51999990000'); assert.equal(com.nome, 'Cliente Sobrenome'); assert.ok(!r.texto.includes('Soro')); assert.ok(!r.texto.includes(p.token));
});

test('retirada na loja e pedido ainda não aceito não aparecem para ele', async () => {
  const m = await motoboy('Ari'), novo = (await t.equipe('POST', '/pedidos', pedido)).json, loja = await separando({ tipo: 'retirada' }), l = await lista(m), ids = [...l.balcao, ...l.comigo].map((x) => x.id);
  assert.ok(!ids.includes(novo.id) && !ids.includes(loja.id));
  for (const id of [novo.id, loja.id]) assert.equal((await m('POST', `/${id}/pegar`, {})).status, 409); assert.equal((await m('POST', '/999999/pegar', {})).status, 404);
});

test('sai, entrega, e o nome dele fica no histórico do balcão', async () => {
  const m = await motoboy('Ari'), p = await separando(); await m('POST', `/${p.id}/pegar`, {});
  let x = t.banco.porId(p.id); assert.equal(x.status, 'caminho'); assert.deepEqual(x.entregador, { id: m.conta.id, nome: 'Ari' });
  assert.equal((await m('POST', `/${p.id}/entreguei`, {})).status, 200); x = t.banco.porId(p.id); assert.equal(x.status, 'entregue'); assert.equal(x.eventos.at(-1).quem, 'Ari');
  const r = await m('GET'), feita = r.json.feitas.find((f) => f.codigo === p.codigo); assert.deepEqual(Object.keys(feita).sort(), ['codigo', 'em', 'pagamento', 'total']); assert.equal(feita.total, 2000);
  assert.ok(!r.json.comigo.some((c) => c.id === p.id)); assert.equal((await m('POST', `/${p.id}/entreguei`, {})).status, 409, 'segundo toque não repete');
});

test('dois entregadores: um não vê nem mexe na entrega do outro', async () => {
  const a = await motoboy('Ari'), b = await motoboy('Bia'), p = await separando(); const [x, y] = await Promise.all([a('POST', `/${p.id}/pegar`, {}), b('POST', `/${p.id}/pegar`, {})]);
  assert.deepEqual([x.status, y.status].sort(), [200, 409]); const outro = x.status === 200 ? b : a, l = await outro('GET'); assert.ok(![...l.json.balcao, ...l.json.comigo].some((e) => e.id === p.id));
  for (const acao of ['entreguei', 'devolver']) assert.equal((await outro('POST', `/${p.id}/${acao}`, { motivo: 'ausente' })).status, 409); assert.equal(t.banco.porId(p.id).status, 'caminho');
});

test('não deu para entregar: volta para a separação com o motivo, e alguém pode sair de novo', async () => {
  const m = await motoboy('Ari'), p = await separando(); await m('POST', `/${p.id}/pegar`, {});
  assert.equal((await m('POST', `/${p.id}/devolver`, { motivo: 'inventado' })).status, 422); assert.equal((await m('POST', `/${p.id}/devolver`, { motivo: 'ausente' })).status, 200);
  let x = t.banco.porId(p.id); assert.equal(x.status, 'separando'); assert.equal(x.entregador, undefined); assert.equal(x.devolvido.quem, 'Ari'); assert.equal(x.devolvido.motivo, 'Ninguém atendeu');
  assert.ok((await lista(m)).balcao.some((e) => e.id === p.id)); await m('POST', `/${p.id}/pegar`, {}); x = t.banco.porId(p.id); assert.equal(x.devolvido, undefined, 'o aviso sai quando ele sai de novo');
  const cliente = await t.chamar('GET', `/api/pedidos/${p.token}`); assert.ok(!cliente.texto.includes('Ari') && !cliente.texto.includes('atendeu'));
});

test('o balcão marcou que saiu: qualquer entregador assume, sem criar uma etapa a mais', async () => {
  const m = await motoboy('Bia'); let p = await separando(); p = await passo(p, 'passar', { para: 'caminho' }); const antes = t.banco.porId(p.id).eventos.length;
  assert.equal((await lista(m)).balcao.find((e) => e.id === p.id)?.saiu, true); assert.equal((await m('POST', `/${p.id}/entreguei`, {})).status, 409, 'antes de assumir, não conclui');
  await m('POST', `/${p.id}/pegar`, {}); const x = t.banco.porId(p.id); assert.equal(x.entregador.nome, 'Bia'); assert.equal(x.eventos.length, antes);
  await passo(x, 'passar', { para: 'separando' }); assert.equal(t.banco.porId(p.id).entregador, undefined, 'voltou para a loja: não está mais com ninguém');
});

test('quem saiu pelo link avulso não aparece como entrega sem dono', async () => {
  const m = await motoboy('Bia'), p = await separando(); assert.equal((await t.chamar('POST', `/api/entrega/${p.tokenEntrega}/passar`, { para: 'caminho' })).status, 200); const l = await lista(m); assert.ok(![...l.balcao, ...l.comigo].some((e) => e.id === p.id));
});

test('a lista muda sozinha, e o aviso não leva dado nenhum', async () => {
  const m = await motoboy('Ari'), v = await escutar(t, '/api/entregas/eventos', m.cookie); await separando(); const d = await v.proximo(); assert.match(d, /data: \{\}/); assert.ok(!d.includes('id')); v.fim();
});

test('conta desativada: a pessoa sai na hora e a entrega que estava com ela volta a aparecer', async () => {
  const m = await motoboy('Caio'), b = await motoboy('Bia'), p = await separando(); await m('POST', `/${p.id}/pegar`, {});
  await t.dono('POST', `/contas/${m.conta.id}`, { ativa: false }); assert.equal((await m('GET')).status, 401); assert.equal((await lista(b)).balcao.find((e) => e.id === p.id)?.saiu, true); assert.equal((await b('POST', `/${p.id}/pegar`, {})).status, 200);
});

test('a permissão vale na hora: funcionário que vira entregador perde o painel e a habilitação', async () => {
  const c = (await t.dono('POST', '/contas', { nome: 'Dani', usuario: 'dani.teste', senha: SENHA, papel: 'equipe', crf: 'RS 11111', crfConferido: true })).json, ck = (await t.entrar('dani.teste', SENHA)).cookie, eu = t.como(ck);
  assert.equal((await eu('GET', '')).status, 200); const x = (await t.dono('POST', `/contas/${c.id}`, { papel: 'entrega' })).json; assert.equal(x.crf, ''); assert.equal((await eu('GET', '')).status, 403);
  assert.equal((await t.dono('POST', '/contas', { nome: 'Eva', usuario: 'eva.teste', senha: SENHA, papel: 'entrega', crf: 'RS 22222', crfConferido: true })).json.campo, 'crf');
});

test('entregador troca a própria senha e sai', async () => {
  const m = await motoboy('Fabi'); assert.equal((await lista(m)).trocarSenha, true, 'a senha do dono é provisória'); assert.equal((await m.painel('POST', '/senha', { atual: SENHA, nova: 'capacete-na-chuva-fina' })).status, 200); assert.equal((await lista(m)).trocarSenha, false);
  assert.equal((await m.painel('POST', '/sair', {})).status, 200); assert.equal((await m('GET')).status, 401);
});

test('banco antigo ganha a permissão nova sem perder conta nem sessão', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'vf-antigo-')), arq = join(pasta, 'b.db');
  try {
    const v = new DatabaseSync(arq); v.exec(`CREATE TABLE contas (id INTEGER PRIMARY KEY, nome TEXT NOT NULL, usuario TEXT NOT NULL UNIQUE, senha TEXT NOT NULL, papel TEXT NOT NULL CHECK (papel IN ('dono', 'equipe')), ativa INTEGER NOT NULL DEFAULT 1, inicial INTEGER NOT NULL DEFAULT 0, digital TEXT NOT NULL DEFAULT '', criada INTEGER NOT NULL, ultimo INTEGER);
      CREATE TABLE sessoes (chave TEXT PRIMARY KEY, conta INTEGER NOT NULL REFERENCES contas (id) ON DELETE CASCADE, fim INTEGER NOT NULL);
      INSERT INTO contas (id, nome, usuario, senha, papel, criada) VALUES (7, 'Dono', 'dono', 'x', 'dono', 1), (9, 'Balcão', 'balcao', 'y', 'equipe', 1); INSERT INTO sessoes VALUES ('s1', 9, 99999999999999);`); v.close();
    for (let i = 0; i < 2; i++) { const b = abrirBanco(arq); abrirContas(b); assert.deepEqual(b.db.prepare('SELECT id, usuario, papel FROM contas ORDER BY id').all().map((x) => ({ ...x })), [{ id: 7, usuario: 'dono', papel: 'dono' }, { id: 9, usuario: 'balcao', papel: 'equipe' }]); assert.equal(b.db.prepare('SELECT count(*) AS n FROM sessoes').get().n, 1); assert.equal(b.db.prepare('PRAGMA foreign_key_check').all().length, 0); assert.equal(b.db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1); b.fechar(); }
    const b = abrirBanco(arq); b.db.exec("INSERT INTO contas (nome, usuario, senha, papel, criada) VALUES ('Moto', 'moto', 'z', 'entrega', 1)"); assert.throws(() => b.db.exec("INSERT INTO contas (nome, usuario, senha, papel, criada) VALUES ('X', 'x', 'z', 'qualquer', 1)")); b.db.exec('DELETE FROM contas WHERE id = 9'); assert.equal(b.db.prepare('SELECT count(*) AS n FROM sessoes').get().n, 0, 'apagar a conta ainda derruba a sessão'); b.fechar();
  } finally { rmSync(pasta, { recursive: true, force: true }); }
});

test('painel e entregas abrem sem a transição entre páginas, que derruba o Safari quando o painel redireciona', async () => {
  for (const [c, tem] of [['/', true], ['/produtos', true], ['/painel', false], ['/entregas', false]]) assert.equal((await t.chamar('GET', c)).texto.includes('@view-transition'), tem, c);
});
