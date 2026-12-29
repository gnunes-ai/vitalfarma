// Várias máquinas dividindo um banco, com atraso de rede, e cada visita caindo em uma máquina sorteada
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { criarNuvem } from '../src/nuvem.mjs';
import { CONTAS } from './ajuda.mjs';

// As mesmas regras de src/guarda.mjs, na memória
function guardaDeTeste() {
  let base = null; const m = new Map(), rede = () => new Promise((r) => setTimeout(r, 1 + Math.random() * 6)), g = { caiu: false, perdeResposta: false, m, base: () => base };
  const passo = (fn) => async (...a) => { await rede(); if (g.caiu) throw new Error('sem rede'); const r = fn(...a); await rede(); return r; };
  g.guarda = {
    preparar: passo(() => {}), base: passo(() => base && { ...base }), criarBase: passo((dados) => { base ??= { versao: 0, dados, em: Date.now() }; }),
    depois: passo((v) => ({ base: base?.versao ?? null, em: base?.em ?? 0, mudancas: [...m.values()].filter((x) => x.versao > v).sort((a, b) => a.versao - b.versao).slice(0, 300) })),
    gravar: passo((v, dados, avisos) => { if (base.versao > v || [...m.keys()].some((k) => k > v)) return false; m.set(v + 1, { versao: v + 1, dados, avisos }); if (g.perdeResposta) { g.perdeResposta = false; throw new Error('resposta perdida'); } return true; }),
    compactar: passo((v, dados) => { if (base.versao >= v) return false; base = { versao: v, dados, em: Date.now() }; for (const k of [...m.keys()]) if (k <= v) m.delete(k); return true; })
  };
  return g;
}
const conf = { proposta: true, contas: CONTAS, diasRetencao: 90, limitePedidos: 500 }, g = guardaDeTeste(), maquinas = []; let http, B, vez = null;
const nova = async (c = conf) => { const n = await criarNuvem({ conf: c, guarda: g.guarda, acompanharCada: 60 }); maquinas.push(n); return n; };
const pedir = async (caminho, corpo, cookie, extra = {}) => { const r = await fetch(B + caminho, { method: corpo === undefined ? 'GET' : 'POST', headers: { ...(corpo === undefined ? {} : { origin: B, 'content-type': 'application/json' }), ...(cookie ? { cookie } : {}), ...extra }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = null; } return { status: r.status, j, t, headers: r.headers }; };
const entrar = async (usuario, senha) => (await pedir('/api/entrar', { usuario, senha })).headers.get('set-cookie')?.split(';')[0];
const encomenda = (n, extra = {}) => ({ itens: [{ slug: 'dorflex-36', qtd: 1 }], tipo: 'entrega', nome: `Cliente ${n}`, telefone: `519888${String(n).padStart(5, '0')}`, endereco: { rua: 'Rua de Teste', numero: '10', bairro: 'Vila Nova' }, pagamento: 'pix', ...extra });
let dono;
before(async () => {
  await Promise.all([nova(), nova(), nova(), nova()]); // ligam todas juntas, com o banco vazio
  http = createServer((req, res) => maquinas[vez ?? Math.floor(Math.random() * maquinas.length)].atender(req, res)); await new Promise((r) => http.listen(0, '127.0.0.1', r)); B = `http://127.0.0.1:${http.address().port}`; dono = await entrar('dono', CONTAS[0].senha);
});
after(() => { maquinas.forEach((m) => m.encerrar()); http.closeAllConnections(); http.close(); });

test('quatro máquinas ligando juntas criam um catálogo, uma conta de cada e um só jogo de exemplos', async () => {
  const { j } = await pedir('/api/painel/contas', undefined, dono); assert.equal(j.contas.length, CONTAS.length);
  const p = (await pedir('/api/painel', undefined, dono)).j.pedidos; assert.equal(new Set(p.map((x) => x.id)).size, p.length); assert.equal(p.filter((x) => x.nome === 'Marina Exemplo').length, 1);
});
test('o login vale em todas as máquinas', async () => { const r = await Promise.all(Array.from({ length: 40 }, () => pedir('/api/painel', undefined, dono))); assert.deepEqual([...new Set(r.map((x) => x.status))], [200]); });
test('vinte pedidos ao mesmo tempo: nenhum se perde, nenhum repete, e todos aparecem em qualquer máquina', async () => {
  const f = await Promise.all(Array.from({ length: 20 }, (_, n) => pedir('/api/pedidos', encomenda(n)))); assert.deepEqual([...new Set(f.map((x) => x.status))], [201]); assert.equal(new Set(f.map((x) => x.j.token)).size, 20);
  for (vez = 0; vez < maquinas.length; vez++) { const l = (await pedir('/api/painel', undefined, dono)).j.pedidos.map((p) => p.codigo); assert.ok(f.every((x) => l.includes(x.j.codigo)), `máquina ${vez}`); } vez = null;
  assert.deepEqual([...new Set((await Promise.all(f.map((x) => pedir(`/api/pedidos/${x.j.token}`)))).map((r) => r.status))], [200]);
});
test('dois toques no mesmo envio, em máquinas diferentes, viram um pedido', async () => {
  const chave = 'mesma-tentativa-0001', r = await Promise.all(Array.from({ length: 6 }, () => pedir('/api/pedidos', encomenda(77, { chave })))); assert.equal(new Set(r.map((x) => x.j.token)).size, 1);
});
test('dois atendentes no mesmo pedido: só um consegue', async () => {
  const { codigo } = (await pedir('/api/pedidos', encomenda(88))).j, p = (await pedir('/api/painel', undefined, dono)).j.pedidos.find((x) => x.codigo === codigo);
  const r = await Promise.all([0, 1, 2].map(() => pedir(`/api/painel/pedidos/${p.id}/passar`, { para: 'cancelado', versao: p.versao }, dono))); assert.deepEqual(r.map((x) => x.status).sort(), [200, 409, 409]);
});
test('o aviso chega na tela aberta em outra máquina', async () => {
  vez = 0; const corte = new AbortController(), r = await fetch(`${B}/api/painel/eventos`, { headers: { cookie: dono }, signal: corte.signal }), l = r.body.pipeThrough(new TextDecoderStream()).getReader(); await l.read();
  vez = 2; assert.equal((await pedir('/api/pedidos', encomenda(99))).status, 201); vez = null;
  const v = await Promise.race([l.read(), new Promise((_, no) => setTimeout(() => no(new Error('não chegou')), 3000))]); assert.match(v.value, /"id":\d+/); corte.abort();
});
test('preço mudado em uma máquina vale nas outras', async () => {
  const p = (await pedir('/api/painel/produtos', undefined, dono)).j.produtos.find((x) => x.slug === 'dorflex-36'); vez = 1; const r = await pedir('/api/painel/produtos/dorflex-36', { ...p, preco: 1234 }, dono); assert.equal(r.status, 200, r.t);
  for (vez = 0; vez < 4; vez++) assert.equal((await pedir('/api/loja')).j.produtos.find((x) => x.slug === 'dorflex-36').preco, 1234); vez = null;
});
test('o limite de tentativas de senha soma todas as máquinas', async () => {
  const r = []; for (let i = 0; i < 12; i++) { vez = i % 4; r.push((await pedir('/api/entrar', { usuario: 'ninguem', senha: 'errada' }, null, { 'x-forwarded-for': '203.0.113.9' })).status); } vez = null; assert.deepEqual(r, [...Array(10).fill(401), 429, 429]);
});
test('resposta perdida depois de gravar: repetir o envio devolve o mesmo pedido', async () => {
  g.perdeResposta = true; const e = encomenda(111, { chave: 'tentativa-que-caiu-1' }), a = await pedir('/api/pedidos', e); assert.equal(a.status, 503); assert.match(a.j.erro, /Tente de novo/);
  const b = await pedir('/api/pedidos', e); assert.equal(b.status, 200); assert.equal((await pedir('/api/painel', undefined, dono)).j.pedidos.filter((p) => p.nome === 'Cliente 111').length, 1);
});
test('banco fora do ar: avisa, não inventa pedido e volta sozinho', async () => {
  g.caiu = true; assert.equal((await pedir('/api/pedidos', encomenda(222))).status, 503); assert.equal((await pedir('/api/painel', undefined, dono)).status, 503); g.caiu = false;
  const r = await pedir('/api/painel', undefined, dono); assert.equal(r.status, 200); assert.ok(!r.j.pedidos.some((p) => p.nome === 'Cliente 222'));
});
test('dado apagado pelo dono some também do histórico de mudanças, e quem ficou para trás se acerta', async () => {
  const { codigo } = (await pedir('/api/pedidos', encomenda(333))).j, achar = async () => (await pedir('/api/painel', undefined, dono)).j.pedidos.find((x) => x.codigo === codigo); let p = await achar(); vez = 0; await pedir('/api/loja'); vez = 3;
  assert.equal((await pedir(`/api/painel/pedidos/${p.id}/passar`, { para: 'cancelado', versao: p.versao }, dono)).status, 200); assert.equal((await pedir('/api/painel/historico/apagar-dados', { ids: [p.id] }, dono)).status, 200);
  assert.equal(g.m.size, 0); const { gunzipSync } = await import('node:zlib'); assert.ok(!gunzipSync(Buffer.from(g.base().dados, 'base64')).includes('51988800333'));
  vez = 0; const h = await pedir('/api/painel/historico?dias=1', undefined, dono); assert.equal(h.j.pedidos.find((x) => x.codigo === codigo).anonimo, true); vez = null;
});
test('máquina nova entra com tudo, e quem é cliente de verdade não é apagado com os exemplos', async () => {
  const n = await nova(); vez = maquinas.indexOf(n); const l = (await pedir('/api/painel', undefined, dono)).j.pedidos; assert.ok(l.some((p) => p.nome === 'Cliente 5')); assert.equal(l.filter((p) => p.nome === 'Marina Exemplo').length, 1); vez = null;
});
