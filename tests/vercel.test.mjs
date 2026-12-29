// A publicação montada precisa funcionar sozinha, longe da pasta do projeto, e sem segredo dentro
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const pasta = mkdtempSync(join(tmpdir(), 'vf-vercel-')), servidor = join(pasta, 'functions', 'site.func'), SENHAS = { SENHA_DONO: 'chave-de-teste-um', SENHA_EQUIPE: 'chave-de-teste-dois', SENHA_FARMACEUTICO: 'chave-de-teste-tres', SENHA_ENTREGADOR: 'chave-de-teste-quatro' };
let http, B;
const pedir = (caminho, corpo) => fetch(B + caminho, corpo === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json', origin: B, 'x-forwarded-proto': 'https' }, body: JSON.stringify(corpo) });
before(async () => {
  execFileSync(process.execPath, [join(import.meta.dirname, '..', 'scripts', 'vercel.mjs'), pasta]);
  Object.assign(process.env, SENHAS); delete process.env.DATABASE_URL; delete process.env.POSTGRES_URL;
  const { default: atender } = await import(pathToFileURL(join(servidor, 'src', 'vercel.mjs')).href);
  http = createServer(atender); await new Promise((ok) => http.listen(0, '127.0.0.1', ok)); B = `http://127.0.0.1:${http.address().port}`;
});
after(() => { http.closeAllConnections(); http.close(); rmSync(pasta, { recursive: true, force: true }); });

test('não leva segredo, banco nem página crua para a parte pública', () => {
  const todos = readdirSync(pasta, { recursive: true }).map(String);
  assert.deepEqual(todos.filter((f) => /(^|[\\/])(\.env|dados|tests)|\.db$/.test(f)), []);
  assert.deepEqual(readdirSync(join(pasta, 'static')).sort(), ['css', 'fonts', 'img', 'js']);
});
test('as páginas abrem, avisam que é demonstração e ficam fora do Google', async () => {
  for (const c of ['/', '/produtos', '/finalizar', '/pedidos', '/painel', '/entregas', '/privacidade', '/produto/dorflex-36']) {
    const r = await pedir(c), html = await r.text(); assert.equal(r.status, 200, c); assert.match(r.headers.get('x-robots-tag'), /noindex/); assert.doesNotMatch(html, /\{\{/, c);
    for (const [, f] of html.matchAll(/(?:src|href)="(\/(?:css|js|img|fonts)\/[^"?#]+)/g)) assert.ok(existsSync(join(pasta, 'static', f)), `${c} pede ${f}`);
  }
  assert.match(await (await pedir('/finalizar')).text(), /este pedido não chega à farmácia/);
});
test('as senhas não aparecem para quem abre o link', async () => assert.deepEqual(await (await pedir('/api/demonstracao')).json(), {}));
test('sem banco externo, não aceita pedido nem login que sumiriam depois', async () => {
  assert.equal((await (await pedir('/api/loja')).json()).aberto, false);
  const r = await pedir('/api/pedidos', { nome: 'Pessoa Teste', telefone: '51900001234', tipo: 'retirada', pagamento: 'pix', itens: [{ slug: 'dorflex-36', qtd: 1 }] }); assert.equal(r.status, 409); assert.match((await r.json()).erro, /pausados/);
  assert.equal((await pedir('/api/entrar', { usuario: 'dono', senha: SENHAS.SENHA_DONO })).status, 401); assert.equal((await pedir('/api/painel')).status, 401);
});
test('a biblioteca do banco vai junto e abre sozinha', async () => { const { neon } = await import(pathToFileURL(join(servidor, 'node_modules', '@neondatabase', 'serverless', 'index.mjs')).href); assert.equal(typeof neon('postgresql://u:s@ep-teste.sa-east-1.aws.neon.tech/b').query, 'function'); });
test('sem senha configurada, a loja abre e o painel fica trancado', () => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('SENHA_')));
  const codigo = `const { default: h } = await import(${JSON.stringify(pathToFileURL(join(servidor, 'src', 'vercel.mjs')).href)}); const s = (await import('node:http')).createServer(h).listen(0, '127.0.0.1', async () => { const B = 'http://127.0.0.1:' + s.address().port, e = await fetch(B + '/api/entrar', { method: 'POST', headers: { origin: B, 'content-type': 'application/json' }, body: '{"usuario":"dono","senha":""}' }); console.log((await fetch(B)).status, e.status, JSON.stringify(await (await fetch(B + '/api/demonstracao')).json())); process.exit(); });`;
  assert.equal(execFileSync(process.execPath, ['--input-type=module', '-e', codigo], { env, stdio: 'pipe' }).toString().trim(), '200 401 {}');
});
test('uso real é recusado: esta publicação perde os pedidos', () => {
  assert.throws(() => execFileSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(pathToFileURL(join(servidor, 'src', 'vercel.mjs')).href)})`], { env: { ...process.env, PROPOSTA: 'nao' }, stdio: 'pipe' }), /banco permanente/);
});
test('o endereço de cada dado do arquivo de rotas existe', () => { const c = JSON.parse(readFileSync(join(pasta, 'config.json'))); assert.equal(c.version, 3); assert.equal(c.routes.at(-1).dest, '/site'); });
