// O efeito dos botões (gota, onda e mola) é da página inicial. Nas outras, o botão só muda de tom.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { subir } from './ajuda.mjs';

const t = subir();
test('só a página inicial carrega o efeito dos botões', async () => {
  const com = async (c) => { const h = (await t.chamar('GET', c)).texto; assert.ok(h.includes('<html'), c); return [h.includes('/css/botoes.css'), h.includes('/js/toque.js'), h.includes('class="vivo"')]; };
  assert.deepEqual(await com('/'), [true, true, true]);
  for (const c of ['/produtos', '/pedidos', '/finalizar', '/privacidade', '/painel', '/entregas', '/nao-existe']) assert.deepEqual(await com(c), [false, false, false], c);
  const paginas = readdirSync(join(import.meta.dirname, '../public')).filter((f) => f.endsWith('.html')); assert.ok(paginas.length >= 11);
});
