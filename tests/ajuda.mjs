// Sobe o sistema inteiro com banco na memória, um por arquivo de teste
import { after, before } from 'node:test';
import { abrirBanco } from '../src/banco.mjs';
import { criarApp } from '../src/app.mjs';

export const CONTAS = [{ papel: 'dono', nome: 'Dono', usuario: 'dono', senha: 'chave-de-teste-um' }, { papel: 'equipe', nome: 'Balcão', usuario: 'balcao', senha: 'chave-de-teste-dois' }, { papel: 'equipe', nome: 'Farmacêutico', usuario: 'farmaceutico', senha: 'chave-de-teste-tres', crf: 'RS 00000' }];
export const pedido = {
  itens: [{ nome: 'Soro fisiológico', qtd: 2 }, { nome: 'Algodão', qtd: 1 }], tipo: 'entrega', nome: 'Cliente Fictício', telefone: '51999990000',
  endereco: { rua: 'Rua de Teste', numero: '10', bairro: 'Vila Nova' }, pagamento: 'dinheiro', troco: 10000
};

export function subir(conf = {}) {
  const t = { agora: Date.now(), cookies: {} }; t.banco = abrirBanco(':memory:', () => t.agora);
  const app = criarApp({ banco: t.banco, conf: { contas: CONTAS, proposta: true, proxyConfiavel: false, limitePedidos: 500, ...conf } });
  t.chamar = async (metodo, caminho, corpo, extra = {}) => {
    const cru = corpo instanceof Uint8Array;
    const r = await fetch(t.raiz + caminho, { method: metodo, body: corpo === undefined ? undefined : cru ? corpo : JSON.stringify(corpo), headers: { ...(metodo === 'POST' ? { origin: t.raiz, 'content-type': cru ? 'image/webp' : 'application/json' } : {}), ...extra } });
    const texto = await r.text(); let json; try { json = JSON.parse(texto); } catch { json = null; }
    return { status: r.status, json, texto, headers: r.headers };
  };
  t.entrar = async (usuario, senha) => { const r = await t.chamar('POST', '/api/entrar', { usuario, senha }); return { ...r, cookie: r.headers.get('set-cookie')?.split(';')[0] }; };
  t.como = (cookie) => (m, c, b) => t.chamar(m, `/api/painel${c}`, b, { cookie });
  before(async () => {
    await new Promise((r) => app.listen(0, '127.0.0.1', r)); t.raiz = `http://127.0.0.1:${app.address().port}`;
    for (const c of CONTAS) { const nome = c.crf ? 'farmacia' : c.papel; t[nome] = t.como(t.cookies[nome] = (await t.entrar(c.usuario, c.senha)).cookie); }
  });
  after(() => { app.encerrar(); t.banco.fechar(); });
  return t;
}
export async function escutar(t, caminho, cookie) {
  const corte = new AbortController(), r = await fetch(t.raiz + caminho, { signal: corte.signal, headers: cookie ? { cookie } : {} }), leitor = r.body.pipeThrough(new TextDecoderStream()).getReader(); await leitor.read();
  return { proximo: async () => (await leitor.read()).value, fim: () => corte.abort() };
}
