// Site de verdade (sem PROPOSTA): remédio com cadastro incompleto não aparece (auditoria 3, G07)
import test from 'node:test';
import assert from 'node:assert/strict';
import { subir } from './ajuda.mjs';
const t = subir({ proposta: false });
test('G07: remédio incompleto fica fora do site, continua no painel e entra quando completa', async () => {
  const site = async () => (await t.chamar('GET', '/api/loja')).json.produtos; assert.equal((await site()).filter((p) => p.corredor === 'remedios').length, 0); assert.ok((await site()).length > 10);
  const p = (await t.dono('GET', '/produtos')).json.produtos.find((x) => x.slug === 'tylenol-750-20'); assert.equal(p.noAr, false); assert.deepEqual(p.faltam, ['registro na Anvisa', 'detentor do registro']);
  assert.equal((await t.dono('POST', '/produtos/tylenol-750-20', { ...p, registro: '1.2345.6789', detentor: 'Empresa Teste' })).json.noAr, true); assert.ok((await site()).some((x) => x.slug === 'tylenol-750-20'));
});
