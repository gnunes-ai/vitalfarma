import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { abrirBanco } from '../src/banco.mjs';
import { abrirContas } from '../src/contas.mjs';
import { criarApp } from '../src/app.mjs';
import { conferirCopia, copiar, restaurar } from '../src/copia.mjs';
import { CONTAS } from './ajuda.mjs';

const preparar = (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'vf-copia-')), caminho = join(pasta, 'pedidos.db'); t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const banco = abrirBanco(caminho), app = criarApp({ banco, conf: { contas: CONTAS, proposta: true } }); app.encerrar(); return { pasta, caminho, banco };
};
const ler = (c, sql) => { const d = new DatabaseSync(c, { readOnly: true }); try { return d.prepare(sql).get(); } finally { d.close(); } };

test('copia com o sistema ligado, estraga o banco e a restauração traz tudo de volta', async (t) => {
  const { caminho, banco } = preparar(t); banco.registrar('Teste', 'antes da cópia');
  const c = await copiar(caminho, 90); assert.ok(c.catalogo > 0 && c.contas > 0);
  banco.registrar('Teste', 'depois da cópia'); banco.fechar();
  const d = new DatabaseSync(caminho); d.exec('DELETE FROM desconto_produtos; DELETE FROM catalogo'); d.close();
  const r = await restaurar(c.arquivo, caminho); assert.equal(r.catalogo, c.catalogo);
  assert.equal(ler(caminho, 'SELECT count(*) n FROM catalogo').n, c.catalogo);
  assert.equal(ler(caminho, "SELECT count(*) n FROM registro WHERE acao = 'depois da cópia'").n, 0);
  assert.equal(ler(r.anterior, 'SELECT count(*) n FROM catalogo').n, 0, 'o banco que estava em uso fica guardado');
  const outra = abrirBanco(caminho); assert.equal(abrirContas(outra, CONTAS).lista().length, c.contas); outra.fechar();
});
test('arquivo errado é recusado e o banco em uso não muda', async (t) => {
  const { pasta, caminho, banco } = preparar(t); banco.fechar(); const antes = ler(caminho, 'SELECT count(*) n FROM catalogo').n, ruim = join(pasta, 'ruim.db'); writeFileSync(ruim, 'isto não é um banco');
  await assert.rejects(restaurar(ruim, caminho), /Nada foi alterado/); await assert.rejects(restaurar(join(pasta, 'nada.db'), caminho), /Não achei/);
  assert.equal(ler(caminho, 'SELECT count(*) n FROM catalogo').n, antes); assert.throws(() => conferirCopia(ruim)); assert.ok(!existsSync(`${caminho}.restaurando`));
});
test('cópia vencida sai no mesmo prazo dos dados, e arquivo de outra pessoa na pasta fica', async (t) => {
  const { caminho, banco, pasta } = preparar(t), velha = await copiar(caminho, 90, Date.now() - 100 * 86_400_000), ha100 = new Date(Date.now() - 100 * 86_400_000);
  utimesSync(velha.arquivo, ha100, ha100); const alheio = join(pasta, 'copias', 'anotacoes.txt'); writeFileSync(alheio, 'x'); utimesSync(alheio, ha100, ha100);
  const nova = await copiar(caminho, 90); banco.fechar(); assert.equal(nova.apagadas, 1); assert.ok(!existsSync(velha.arquivo)); assert.equal(readdirSync(join(pasta, 'copias')).length, 2);
});
