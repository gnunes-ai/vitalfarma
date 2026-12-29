import { criarApp } from './src/app.mjs';
import { abrirBanco } from './src/banco.mjs';
import { lerConfiguracao } from './src/configuracao.mjs';

const conf = lerConfiguracao(import.meta.dirname);
const banco = abrirBanco(conf.banco);
const app = criarApp({ banco, conf });

const limpar = () => {
  const n = banco.apagarAntigos(conf.diasRetencao);
  banco.limparFotos();
  if (n) console.log(`Dados pessoais apagados de ${n} pedido(s) antigo(s).`);
};
limpar();
setInterval(limpar, 6 * 3_600_000).unref();

app.listen(conf.porta, () => {
  console.log(`Site:   http://localhost:${conf.porta}`);
  console.log(`Painel: http://localhost:${conf.porta}/painel (contas iniciais no arquivo .env)`);
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { app.encerrar(); banco.fechar(); process.exit(0); });
