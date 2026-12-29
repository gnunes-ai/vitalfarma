// Cópia de segurança do banco. Pode rodar com o sistema ligado.
// Copiar:     npm run copia
// Conferir:   npm run copia -- conferir dados/copias/ARQUIVO.db
// Restaurar:  npm run copia -- restaurar dados/copias/ARQUIVO.db   (com o sistema desligado)
import { join, resolve } from 'node:path';
import { lerConfiguracao } from '../src/configuracao.mjs';
import { conferirCopia, copiar, restaurar } from '../src/copia.mjs';

const conf = lerConfiguracao(join(import.meta.dirname, '..')), [acao = 'copiar', arquivo] = process.argv.slice(2);
const ligado = async () => { try { await fetch(`http://127.0.0.1:${conf.porta}/`, { signal: AbortSignal.timeout(1500) }); return true; } catch { return false; } };
const resumo = (r) => `${r.pedidos} pedidos, ${r.catalogo} produtos e ${r.contas} contas`;
try {
  if (acao === 'copiar') { const r = await copiar(conf.banco, conf.diasRetencao); console.log(`Cópia pronta e conferida: ${r.arquivo}\n${resumo(r)}.${r.apagadas ? ` ${r.apagadas} cópia(s) vencida(s) apagada(s).` : ''}\nGuarde outra cópia fora deste computador.`); }
  else if (acao === 'conferir' && arquivo) console.log(`Cópia boa: ${resumo(conferirCopia(resolve(arquivo)))}.`);
  else if (acao === 'restaurar' && arquivo) {
    if (await ligado()) throw new Error('Desligue o sistema antes de restaurar.');
    const r = await restaurar(resolve(arquivo), conf.banco); console.log(`Restaurado: ${resumo(r)}.${r.anterior ? `\nO banco que estava em uso foi guardado em ${r.anterior}` : ''}`);
  } else throw new Error('Use: npm run copia, npm run copia -- conferir ARQUIVO ou npm run copia -- restaurar ARQUIVO');
} catch (e) { console.error(e.message); process.exitCode = 1; }
