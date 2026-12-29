// A hospedagem guarda só o resumo da senha: ele cria a conta, mas não serve para entrar
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { abrirBanco } from '../src/banco.mjs';
import { abrirContas } from '../src/contas.mjs';

const SENHA = 'chave-de-teste-um', conta = (senha) => [{ papel: 'dono', nome: 'Dono', usuario: 'dono', senha }];
test('o resumo abre a conta com a senha verdadeira, e só com ela', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'vf-resumo-'));
  try {
    writeFileSync(join(pasta, 'a.env'), `# senhas\nSENHA_DONO=${SENHA}\nOUTRA=nao-vai\n`); execFileSync(process.execPath, [join(import.meta.dirname, '..', 'scripts', 'resumos.mjs'), join(pasta, 'a.env'), join(pasta, 'b.env')]);
    const texto = readFileSync(join(pasta, 'b.env'), 'utf8'), { SENHA_DONO: resumo, ...resto } = parseEnv(texto); assert.ok(!texto.includes(SENHA)); assert.deepEqual(resto, {}); assert.match(resumo, /^resumo\.[\w-]+$/);
    const banco = abrirBanco(':memory:'), contas = abrirContas(banco, conta(resumo)); assert.ok((await contas.entrar('dono', SENHA)).chave);
    for (const errada of [resumo, `${SENHA}x`]) assert.ok(!(await contas.entrar('dono', errada).catch(() => null))?.chave);
    assert.ok(!JSON.stringify(banco.db.prepare('SELECT * FROM contas').all()).includes(SENHA)); banco.fechar();
  } finally { rmSync(pasta, { recursive: true, force: true }); }
});
test('resumo cortado ou com custo fraco é recusado', () => {
  for (const r of ['scrypt$65536$8$2$abc', `scrypt$2$1$1$${'a'.repeat(22)}$${'b'.repeat(43)}`]) { const banco = abrirBanco(':memory:'); assert.throws(() => abrirContas(banco, conta(`resumo.${Buffer.from(r).toString('base64url')}`)), /Gere de novo/); banco.fechar(); }
});
