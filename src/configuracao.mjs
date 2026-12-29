import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { parseEnv } from 'node:util';

const sortear = () => randomBytes(12).toString('base64url');

export function lerConfiguracao(raiz) {
  const arquivo = join(raiz, '.env');
  if (!process.env.SENHA_DONO && !process.env.SENHA_PAINEL && !existsSync(arquivo)) {
    const modelo = readFileSync(join(raiz, '.env.example'), 'utf8');
    writeFileSync(arquivo, modelo.replace(/^SENHA_(DONO|EQUIPE)=.*$/gm, (_, q) => `SENHA_${q}=${sortear()}`), { mode: 0o600 });
    console.log('Arquivo .env criado com senhas aleatórias para o painel.');
  }
  const ler = () => (existsSync(arquivo) ? parseEnv(readFileSync(arquivo, 'utf8')) : {});
  let env = { ...ler(), ...process.env };
  // .env antigo, de quando havia uma senha só: ela vira a do dono e a equipe ganha a dela
  if (existsSync(arquivo) && ler().SENHA_PAINEL && !env.SENHA_EQUIPE) {
    appendFileSync(arquivo, `\n# Senha inicial da conta "balcao" (funcionários)\nSENHA_EQUIPE=${sortear()}\n`);
    env = { ...ler(), ...process.env };
  }
  // Conta fictícia de farmacêutico, só na demonstração, para mostrar a conferência da receita
  if (existsSync(arquivo) && env.PROPOSTA !== 'nao' && !env.SENHA_FARMACEUTICO) { appendFileSync(arquivo, `\n# Senha da conta fictícia "farmaceutico", que só existe na demonstração\nSENHA_FARMACEUTICO=${sortear()}\n`); env = { ...ler(), ...process.env }; }
  // Entregador fictício, também só na demonstração
  if (existsSync(arquivo) && env.PROPOSTA !== 'nao' && !env.SENHA_ENTREGADOR) { appendFileSync(arquivo, `\n# Senha da conta fictícia "entregador", que só existe na demonstração\nSENHA_ENTREGADOR=${sortear()}\n`); env = { ...ler(), ...process.env }; }
  const dono = env.SENHA_DONO || env.SENHA_PAINEL || '';
  if (dono.length < 12) throw new Error('Defina SENHA_DONO no arquivo .env com pelo menos 12 caracteres.');
  const dias = Number(env.DIAS_RETENCAO || 90);
  if (!Number.isInteger(dias) || dias < 1) throw new Error('DIAS_RETENCAO precisa ser um número inteiro de dias.');
  return {
    porta: Number(env.PORTA || env.PORT || 4310),
    contas: [{ papel: 'dono', nome: 'Dono', usuario: 'dono', senha: dono }, ...((env.SENHA_EQUIPE ?? '').length >= 12 ? [{ papel: 'equipe', nome: 'Balcão', usuario: 'balcao', senha: env.SENHA_EQUIPE }] : []), ...(env.PROPOSTA !== 'nao' && (env.SENHA_FARMACEUTICO ?? '').length >= 12 ? [{ papel: 'equipe', nome: 'Farmacêutico', usuario: 'farmaceutico', senha: env.SENHA_FARMACEUTICO, crf: 'CRF fictício' }] : []), ...(env.PROPOSTA !== 'nao' && (env.SENHA_ENTREGADOR ?? '').length >= 12 ? [{ papel: 'entrega', nome: 'Entregador', usuario: 'entregador', senha: env.SENHA_ENTREGADOR }] : [])],
    proxyConfiavel: env.PROXY_CONFIAVEL === 'sim',
    proposta: env.PROPOSTA !== 'nao',
    mostrarSenha: env.MOSTRAR_SENHA === 'sim',
    diasRetencao: dias,
    banco: env.BANCO || join(raiz, 'dados', 'pedidos.db')
  };
}
