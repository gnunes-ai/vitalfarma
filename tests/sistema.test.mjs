import test from 'node:test';
import assert from 'node:assert/strict';
import { criarApp } from '../src/app.mjs';
import { CONTAS, escutar, pedido, subir } from './ajuda.mjs';

const t = subir({ limitePedidos: 12 }), { banco, chamar } = t;
const balcao = (m, c, b) => t.dono(m, c.replace('/api/painel', ''), b);

test('jornada completa: cliente, balcão e entregador', async () => {
  const { json: { token, acesso } } = await chamar('POST', '/api/pedidos', pedido), eu = { 'x-acesso': acesso };
  let p = (await balcao('GET', '/api/painel')).json.pedidos.find((x) => x.token === token);
  assert.equal(p.status, 'novo');

  assert.equal((await chamar('POST', `/api/pedidos/${token}/aprovar`, { total: null, versao: p.versao }, eu)).status, 409, 'não aprova sem preço');
  p = (await balcao('POST', `/api/painel/pedidos/${p.id}/triagem`, { versao: p.versao, receita: false })).json;
  const orc = { versao: p.versao, itens: [{ preco: 850 }, { falta: true }], taxa: 0, minutos: 40, nota: '' };
  p = (await balcao('POST', `/api/painel/pedidos/${p.id}/orcamento`, orc)).json;
  assert.equal(p.total, 1700);
  assert.equal((await balcao('POST', `/api/painel/pedidos/${p.id}/orcamento`, orc)).status, 409, 'versão antiga');

  assert.equal((await chamar('POST', `/api/pedidos/${token}/aprovar`, { total: 1, versao: p.versao }, eu)).status, 409, 'total diferente do visto');
  assert.equal((await chamar('POST', `/api/pedidos/${token}/aprovar`, { total: 1700, versao: p.versao - 1 }, eu)).status, 409, 'versão que o cliente não viu');
  assert.equal((await chamar('POST', `/api/pedidos/${token}/aprovar`, { total: 1700, versao: p.versao })).status, 403, 'só com o link não aprova');
  const ap = await chamar('POST', `/api/pedidos/${token}/aprovar`, { total: 1700, versao: p.versao }, eu);
  assert.equal(ap.json.status, 'separando');
  assert.equal(ap.json.previsao, t.agora + 40 * 60_000);
  assert.equal((await chamar('POST', `/api/pedidos/${token}/cancelar`, {}, eu)).status, 409);

  const ent = `/api/entrega/${p.tokenEntrega}`;
  const visto = await chamar('GET', ent);
  assert.equal(visto.json.endereco.rua, 'Rua de Teste');
  assert.ok(!visto.texto.includes('Soro'), 'entregador não vê produtos');
  assert.equal((await chamar('POST', `${ent}/passar`, { para: 'entregue' })).status, 409, 'não pula etapa');
  assert.equal((await chamar('POST', `${ent}/passar`, { para: 'caminho' })).status, 200);
  const fim = await chamar('POST', `${ent}/passar`, { para: 'entregue' });
  assert.equal(fim.json.endereco, undefined, 'endereço some depois da entrega');
  assert.equal((await chamar('GET', `/api/pedidos/${token}`)).json.status, 'entregue');
});

test('o link do cliente não revela telefone, link do entregador nem ids', async () => {
  const { json: { token } } = await chamar('POST', '/api/pedidos', pedido);
  const { texto, json } = await chamar('GET', `/api/pedidos/${token}`);
  const p = banco.porToken(token);
  for (const s of [p.telefone, p.tokenEntrega, 'Fictício']) assert.ok(!texto.includes(s), s);
  assert.equal(json.id, undefined);
  assert.equal((await chamar('GET', `/api/entrega/${token}`)).status, 404, 'link do cliente não abre o do entregador');
  assert.equal((await chamar('GET', `/api/pedidos/${p.tokenEntrega}`)).status, 404);
  assert.equal((await chamar('GET', '/api/pedidos/1')).status, 404);
});

test('recusa envio de outro site, formato errado e corpo gigante', async () => {
  assert.equal((await chamar('POST', '/api/pedidos', pedido, { origin: 'https://outro.site' })).status, 403);
  assert.equal((await chamar('POST', '/api/pedidos', pedido, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await chamar('POST', '/api/pedidos', { ...pedido, obs: 'x'.repeat(40_000) })).status, 413);
  assert.equal((await chamar('POST', '/api/pedidos', { ...pedido, nome: '' })).json.campo, 'nome');
});

test('texto malicioso é só texto, e consulta ao banco não quebra', async () => {
  const nome = `Robert'); DROP TABLE pedidos;--`;
  const { json } = await chamar('POST', '/api/pedidos', { ...pedido, nome });
  assert.equal(banco.porToken(json.token).nome, nome);
});

test('pausar pelo painel impede novos pedidos do site, não os do balcão', async () => {
  await balcao('POST', '/api/painel/aberto', { aberto: false });
  assert.equal((await chamar('POST', '/api/pedidos', pedido)).status, 409);
  assert.equal((await balcao('POST', '/api/painel/pedidos', pedido)).status, 201);
  await balcao('POST', '/api/painel/aberto', { aberto: true });
  assert.equal((await chamar('GET', '/api/loja')).json.aberto, true);
});

test('avisa o cliente em tempo real', async () => {
  const { json: { token, acesso } } = await chamar('POST', '/api/pedidos', pedido);
  const ouvido = await escutar(t, `/api/pedidos/${token}/eventos`);
  await chamar('POST', `/api/pedidos/${token}/cancelar`, {}, { 'x-acesso': acesso });
  assert.match(await ouvido.proximo(), /data:/); ouvido.fim();
});

test('apaga dados pessoais só de pedidos concluídos e antigos', async () => {
  const velho = banco.criar({ ...pedido, receita: false, obs: '' }, 'site');
  banco.passar(velho, 'cancelado', 'balcao');
  const vivo = banco.criar({ ...pedido, receita: false, obs: '' }, 'site');
  t.agora += 91 * 86_400_000;
  assert.ok(banco.apagarAntigos(90) >= 1);
  assert.equal(banco.porToken(velho.token), undefined);
  assert.equal(banco.porId(velho.id).nome, undefined);
  assert.equal(banco.porId(vivo.id).nome, 'Cliente Fictício');
});

test('limite de pedidos por aparelho', async () => {
  let ultimo;
  for (let i = 0; i < 14; i++) ultimo = await chamar('POST', '/api/pedidos', pedido);
  assert.equal(ultimo.status, 429);
});

test('loja: preço vem do servidor, e o aceite segue direto quando nada mudou', async () => {
  const base = { ...pedido, tipo: 'retirada', itens: [{ slug: 'dorflex-36', qtd: 2, preco: 1, nome: 'Outro' }] };
  const preco = (await chamar('GET', '/api/loja')).json.produtos.find((p) => p.slug === 'dorflex-36').preco;
  const p = (await balcao('POST', '/api/painel/pedidos', base)).json;
  assert.equal(p.estimado, preco * 2, 'preço enviado pelo navegador é ignorado');
  const aceito = (await balcao('POST', `/api/painel/pedidos/${p.id}/orcamento`, { versao: p.versao, itens: [{ preco }], taxa: 0, minutos: 30 })).json;
  assert.equal(aceito.status, 'separando');
  const q = (await balcao('POST', '/api/painel/pedidos', base)).json;
  assert.equal((await balcao('POST', `/api/painel/pedidos/${q.id}/orcamento`, { versao: q.versao, itens: [{ preco: preco + 1 }], minutos: 30 })).json.status, 'aguardando', 'preço diferente pede aprovação');
});

test('loja: recusa produto inexistente, repetido ou em falta', async () => {
  const manda = (itens) => balcao('POST', '/api/painel/pedidos', { ...pedido, itens });
  for (const slug of ['nao-existe', '__proto__', 'constructor', null, 5]) assert.equal((await manda([{ slug, qtd: 1 }])).status, 422, String(slug));
  assert.equal((await manda([{ slug: 'dorflex-36', qtd: 1 }, { slug: 'dorflex-36', qtd: 1 }])).status, 422);
  await balcao('POST', '/api/painel/produtos/dorflex-36/disponivel', { disponivel: false });
  assert.equal((await manda([{ slug: 'dorflex-36', qtd: 1 }])).status, 422);
  await balcao('POST', '/api/painel/produtos/dorflex-36/disponivel', { disponivel: true });
  assert.equal((await manda([{ slug: 'dorflex-36', qtd: 1 }])).status, 201);
});

test('loja: remédio com receita só passa depois da conferência', async () => {
  const r = (await chamar('GET', '/api/loja')).json.produtos.find((p) => p.receita);
  const p = (await balcao('POST', '/api/painel/pedidos', { ...pedido, itens: [{ slug: r.slug, qtd: 1 }] })).json;
  assert.equal(p.receita, true);
  const corpo = { versao: p.versao, itens: [{ preco: r.preco }], taxa: 0, minutos: 30 };
  assert.equal((await balcao('POST', `/api/painel/pedidos/${p.id}/orcamento`, corpo)).status, 422);
  assert.equal((await balcao('POST', `/api/painel/pedidos/${p.id}/orcamento`, { ...corpo, receitaConferida: true })).status, 422, 'marcar uma caixinha não vale mais');
  const conferir = { versao: p.versao, resultado: 'conferida', nota: '' };
  assert.equal((await balcao('POST', `/api/painel/pedidos/${p.id}/receita`, conferir)).status, 403, 'dono sem CRF não confere');
  const q = (await t.farmacia('POST', `/pedidos/${p.id}/receita`, conferir)).json;
  assert.equal((await balcao('POST', `/api/painel/pedidos/${p.id}/orcamento`, { ...corpo, versao: q.versao })).status, 200);
});

test('as contas da demonstração não saem fora da demonstração', async () => {
  assert.deepEqual((await chamar('GET', '/api/demonstracao')).json.contas.map((c) => c.usuario), CONTAS.map((c) => c.usuario));
  for (const conf of [{ proposta: false }, { proposta: true, proxyConfiavel: true }]) {
    const outro = criarApp({ banco, conf: { contas: CONTAS, proxyConfiavel: false, ...conf } });
    await new Promise((r) => outro.listen(0, '127.0.0.1', r));
    const r = await fetch(`http://127.0.0.1:${outro.address().port}/api/demonstracao`);
    assert.deepEqual(await r.json(), {}); outro.encerrar();
  }
});

test('todas as páginas montam sem marcação sobrando', async () => {
  const { produtos } = (await chamar('GET', '/api/loja')).json;
  for (const c of ['/', '/produtos', '/finalizar', '/pedidos', '/painel', '/privacidade', ...produtos.map((p) => `/produto/${p.slug}`)]) {
    const r = await chamar('GET', c); assert.equal(r.status, 200, c); assert.ok(!/\{\{|undefined|NaN/.test(r.texto), c);
  }
  assert.equal((await chamar('GET', '/produto/nao-existe')).status, 404);
});
