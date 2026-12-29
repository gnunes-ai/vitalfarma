// Entrada da publicação na Vercel. Com DATABASE_URL (Postgres do Neon) funciona inteiro.
// Sem ela, a loja abre só para ver: pedidos pausados e painel trancado.
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { lerConfiguracao } from './configuracao.mjs';
import { criarGuarda } from './guarda.mjs';
import { criarNuvem } from './nuvem.mjs';

const endereco = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const semSenha = !process.env.SENHA_DONO; if (semSenha) { process.env.SENHA_DONO = randomBytes(24).toString('base64url'); console.warn('Defina SENHA_DONO nas variáveis do projeto para abrir o painel.'); }
const conf = lerConfiguracao(join(import.meta.dirname, '..')); if (semSenha) conf.contas = [];
if (!conf.proposta && !endereco) throw new Error('PROPOSTA=nao precisa de um banco permanente. Sem DATABASE_URL os pedidos se perdem.');

async function ligar() {
  if (!endereco) return criarNuvem({ conf });
  const { neon } = await import('@neondatabase/serverless'), sql = neon(endereco);
  return criarNuvem({ conf, guarda: criarGuarda((texto, valores) => sql.query(texto, valores, { fetchOptions: { signal: AbortSignal.timeout(9000) } })) });
}
let site;
export default async (req, res) => {
  try { site ??= ligar(); await (await site).atender(req, res); } catch (e) {
    site = undefined; console.error('Não consegui ligar:', e.message); // a próxima visita tenta de novo
    if (!res.headersSent) res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '5' }); res.end('O site está voltando. Atualize em instantes.');
  }
};
