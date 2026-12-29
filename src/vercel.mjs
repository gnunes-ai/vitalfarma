// Entrada da demonstração publicada na Vercel.
// A Vercel não guarda arquivos: o banco fica na memória, nasce com pedidos de exemplo e some quando ela desliga
// ou troca a máquina. Serve para mostrar o site. Para uso real é preciso hospedagem com disco ou banco externo.
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { criarApp } from './app.mjs';
import { abrirBanco } from './banco.mjs';
import { abrirCatalogo } from './catalogo.mjs';
import { lerConfiguracao } from './configuracao.mjs';
import { abrirContas } from './contas.mjs';
import { encherDeExemplos } from './exemplo.mjs';

// Sem senha nas variáveis do projeto, a loja funciona e o painel fica trancado: ninguém sabe a senha sorteada
if (!process.env.SENHA_DONO) { process.env.SENHA_DONO = randomBytes(24).toString('base64url'); console.warn('Defina SENHA_DONO nas variáveis do projeto para abrir o painel.'); }
const conf = lerConfiguracao(join(import.meta.dirname, '..'));
if (!conf.proposta) throw new Error('PROPOSTA=nao precisa de um banco permanente. Esta publicação perde os pedidos.');
let hora = null;
const banco = abrirBanco(':memory:', () => hora ?? Date.now());
abrirContas(banco, conf.contas);
encherDeExemplos(banco, abrirCatalogo(banco), (h) => { hora = h; });
// O limite da Vercel é de 300 segundos por conexão
const app = criarApp({ banco, conf: { ...conf, proxyConfiavel: true, avisoEnvio: true, eventosAte: 280_000 } });
export default (req, res) => app.emit('request', req, res);
