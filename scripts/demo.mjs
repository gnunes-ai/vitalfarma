// Enche o painel com pedidos de exemplo. Rode pouco antes de apresentar: npm run demo
// Só apaga pedidos de exemplo (telefone fictício 51 90000-xxxx). Pedidos de verdade ficam como estão.
import { join } from 'node:path';
import { lerConfiguracao } from '../src/configuracao.mjs';
import { abrirBanco } from '../src/banco.mjs';
import { abrirCatalogo } from '../src/catalogo.mjs';
import { abrirContas } from '../src/contas.mjs';
import { encherDeExemplos } from '../src/exemplo.mjs';

const conf = lerConfiguracao(join(import.meta.dirname, '..'));
if (!conf.proposta) throw new Error('PROPOSTA=nao: este banco é de uso real, então não crio pedidos de exemplo.');
let hora = null;
const banco = abrirBanco(conf.banco, () => hora ?? Date.now());
banco.db.exec("DELETE FROM pedidos WHERE json_extract(dados, '$.telefone') LIKE '5190000%'");
abrirContas(banco, conf.contas); // as entregas de exemplo ficam com a conta fictícia de entregador
const n = encherDeExemplos(banco, abrirCatalogo(banco), (h) => { hora = h; });
banco.fechar();
console.log(`${n} pedidos de exemplo criados. Atualize a página do painel.`);
