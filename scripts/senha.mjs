// Recupera o acesso de quem esqueceu a senha. Só funciona no computador onde o sistema está instalado.
// Uso: npm run senha -- dono
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { lerConfiguracao } from '../src/configuracao.mjs';
import { abrirBanco } from '../src/banco.mjs';
import { abrirContas } from '../src/contas.mjs';

const conf = lerConfiguracao(join(import.meta.dirname, '..')), banco = abrirBanco(conf.banco), contas = abrirContas(banco, conf.contas);
const usuario = process.argv[2], c = contas.lista().find((x) => x.usuario === usuario);
if (!c) { console.log(`Escolha uma conta: ${contas.lista().map((x) => x.usuario).join(', ')}\nExemplo: npm run senha -- dono`); process.exitCode = 1; }
else {
  const nova = randomBytes(9).toString('base64url');
  await contas.mudar(c.id, { senha: nova, ativa: true }, 0); banco.registrar('Servidor', `Criou nova senha para ${c.nome}`);
  console.log(`Nova senha de ${c.usuario}: ${nova}\nEntre no painel e troque por uma sua.`);
}
banco.fechar();
