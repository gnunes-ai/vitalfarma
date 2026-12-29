// Prepara as senhas iniciais para a hospedagem sem entregar nenhuma: node scripts/resumos.mjs .env.vercel saida.env
// A saída tem os mesmos nomes, com o resumo no lugar da senha. Quem lê a saída não consegue entrar com ela.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { resumoParaFora } from '../src/contas.mjs';

const [, , entrada, saida] = process.argv; if (!entrada || !saida) { console.error('Use: node scripts/resumos.mjs .env.vercel saida.env'); process.exit(2); }
const senhas = Object.entries(parseEnv(readFileSync(entrada, 'utf8'))).filter(([k]) => /^SENHA_[A-Z]+$/.test(k));
for (const [k, v] of senhas) if (v.length < 12 || v.startsWith('resumo.')) { console.error(`${k} precisa ser uma senha com 12 caracteres ou mais.`); process.exit(1); }
writeFileSync(saida, senhas.map(([k, v]) => `${k}=${resumoParaFora(v)}\n`).join(''), { mode: 0o600 });
console.log(`Preparadas: ${senhas.map(([k]) => k).join(', ')}`);
