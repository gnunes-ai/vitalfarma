import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { escutar, pedido, subir } from './ajuda.mjs';

const t = subir(), loja = async () => (await t.chamar('GET', '/api/loja')).json.produtos, acha = async (slug) => (await loja()).find((p) => p.slug === slug);
const novo = { nome: 'Creme de Teste', marca: 'Marca', detalhe: '56 g', corredor: 'pele', preco: 1250 };
const webp = readFileSync(new URL('../public/img/p/nivea-creme-lata-56.webp', import.meta.url));

test('criar, editar, excluir e trazer de volta aparece no site na hora', async () => {
  const p = (await t.dono('POST', '/produtos', novo)).json; assert.equal(p.slug, 'creme-de-teste-56-g'); assert.equal((await acha(p.slug)).preco, 1250); assert.equal((await t.chamar('GET', '/produto/' + p.slug)).status, 200);
  await t.dono('POST', '/produtos/' + p.slug, { ...novo, versao: p.versao, nome: 'Creme Novo', preco: 990 }); assert.deepEqual([(await acha(p.slug)).nome, (await acha(p.slug)).preco], ['Creme Novo', 990]);
  assert.match((await t.chamar('GET', '/produto/' + p.slug)).texto, /Creme Novo/);
  await t.dono('POST', `/produtos/${p.slug}/excluir`, {}); assert.equal(await acha(p.slug), undefined); assert.equal((await t.chamar('GET', '/produto/' + p.slug)).status, 404);
  assert.equal((await t.dono('POST', '/pedidos', { ...pedido, itens: [{ slug: p.slug, qtd: 1 }] })).status, 422, 'excluído não se compra');
  await t.dono('POST', `/produtos/${p.slug}/restaurar`, {}); assert.ok(await acha(p.slug));
  const outro = (await t.dono('POST', '/produtos', novo)).json; assert.notEqual(outro.slug, p.slug, 'nome repetido não apaga o outro');
});

test('recusa cadastro errado', async () => {
  for (const [corpo, campo] of [[{ preco: 0 }, 'preco'], [{ preco: -5 }, 'preco'], [{ preco: 12.5 }, 'preco'], [{ nome: '' }, 'nome'], [{ corredor: '__proto__' }, 'corredor'], [{ foto: 'https://outro.site/x.png' }, 'foto'], [{ foto: '/foto/nao-existe-esta-foto' }, 'foto'], [{ receita: true }, 'corredor']]) assert.equal((await t.dono('POST', '/produtos', { ...novo, ...corpo })).json.campo, campo, JSON.stringify(corpo));
  assert.equal((await t.dono('POST', '/produtos/nao-existe', novo)).status, 422);
});

test('nome com código vira texto na página', async () => {
  const p = (await t.dono('POST', '/produtos', { ...novo, nome: '<script>alert(1)</script>' })).json, { texto } = await t.chamar('GET', '/produto/' + p.slug);
  assert.ok(!texto.includes('<script>alert')); await t.dono('POST', `/produtos/${p.slug}/excluir`, {});
});

test('fotos: só imagem de verdade, no tamanho certo', async () => {
  const r = await t.dono('POST', '/fotos', webp); assert.equal(r.status, 201); const f = await fetch(t.raiz + r.json.foto); assert.equal(f.headers.get('content-type'), 'image/webp'); assert.equal(f.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await t.dono('POST', '/produtos', { ...novo, foto: r.json.foto })).json.foto, r.json.foto);
  assert.equal((await t.dono('POST', '/fotos', Buffer.from('<svg onload="alert(1)" xmlns="http://www.w3.org/2000/svg"></svg>'))).status, 422, 'conteúdo que não é imagem');
  assert.equal((await t.dono('POST', '/fotos', Buffer.alloc(1_600_000))).status, 413);
});

test('quem está com o site aberto recebe a mudança', async () => {
  const site = await escutar(t, '/api/loja/eventos');
  for (const [quem, rota, corpo] of [['equipe', '/produtos/dorflex-36/disponivel', { disponivel: false }], ['equipe', '/produtos/dorflex-36/disponivel', { disponivel: true }], ['dono', '/ajustes', { faixa: 'Aberto no feriado', horario: '' }]]) { const v = site.proximo(); assert.equal((await t[quem]('POST', rota, corpo)).status, 200); assert.match(await v, /data:/, rota); }
  site.fim(); assert.match((await t.chamar('GET', '/')).texto, /Aberto no feriado/); await t.dono('POST', '/ajustes', { faixa: '', horario: '' });
});

test('limpar tira do quadro; excluir apaga só o que terminou', async () => {
  const vivo = (await t.dono('POST', '/pedidos', pedido)).json, morto = (await t.dono('POST', '/pedidos', pedido)).json;
  await t.dono('POST', `/pedidos/${morto.id}/passar`, { versao: morto.versao, para: 'cancelado' });
  const quadro = async () => (await t.dono('GET', '')).json.pedidos.map((p) => p.id), hist = async () => (await t.dono('GET', '/historico?dias=1')).json.pedidos.map((p) => p.id);
  assert.ok((await quadro()).includes(morto.id)); await t.equipe('POST', '/arquivar', {}); assert.ok(!(await quadro()).includes(morto.id)); assert.ok((await quadro()).includes(vivo.id)); assert.ok((await hist()).includes(morto.id), 'continua no histórico');
  assert.equal((await t.dono('POST', '/historico/excluir', { ids: [vivo.id, morto.id], motivo: 'teste' })).json.excluidos, 1); assert.ok(t.banco.porId(vivo.id)); assert.ok(!(await hist()).includes(morto.id));
  for (const ids of [undefined, [], ['1'], [1.5]]) assert.equal((await t.dono('POST', '/historico/excluir', { ids })).status, 422);
});
