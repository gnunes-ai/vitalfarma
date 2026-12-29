// O mesmo site, para hospedagem que liga várias máquinas e não guarda arquivos (Vercel).
import { Readable } from 'node:stream';
import { criarApp } from './app.mjs';
import { abrirBanco } from './banco.mjs';
import { abrirCatalogo } from './catalogo.mjs';
import { abrirContas } from './contas.mjs';
import { encherDeExemplos } from './exemplo.mjs';
import { criarSincronia } from './sincronia.mjs';

const HORA = 3_600_000, MAXIMO = 1_600_000; // o servidor recusa bem antes; aqui só não deixa encher a memória
async function corpoDe(req) { const p = []; let n = 0; for await (const c of req) { p.push(c); if ((n += c.length) > MAXIMO) break; } return Buffer.concat(p); }
// Guarda a resposta até a gravação valer
class Rascunho {
  headersSent = false; status = 200; cabecalhos = {}; corpo;
  writeHead(status, cabecalhos) { this.headersSent = true; Object.assign(this, { status, cabecalhos }); return this; }
  end(corpo) { this.corpo = corpo; }
}

export async function criarNuvem({ conf, guarda, acompanharCada = 2500 }) {
  let hora = null, app; const banco = abrirBanco(':memory:', () => hora ?? Date.now()), marcar = (h) => { hora = h; };
  const comum = { ...conf, proxyConfiavel: true, avisoEnvio: conf.proposta, eventosAte: 280_000, semAvisosDaLoja: true };
  if (!guarda) { // sem banco externo, só a vitrine: pedido e login sumiriam entre uma máquina e outra
    banco.ajustar('aberto', 'nao'); encherDeExemplos(banco, abrirCatalogo(banco), marcar);
    app = criarApp({ banco, conf: { ...comum, contas: [] } }); return { atender: (req, res) => app.emit('request', req, res), encerrar: () => app.encerrar() };
  }
  abrirContas(banco, []); abrirCatalogo(banco); // deixa as tabelas prontas antes de receber o conteúdo
  const sinc = criarSincronia({ banco, guarda, aoMudar: () => app?.recarregar(), aoAvisar: (canal, dado) => app?.entregarAviso(canal, dado) });
  await sinc.abrir();
  app = await sinc.operar(() => criarApp({ banco, conf: { ...comum, limitesNoBanco: true, guardarAviso: sinc.guardarAviso } }));
  const visita = app.listeners('request')[0];
  // Pedido de exemplo envelhece: "há 3 minutos" vira "há 3 dias". Ao ligar, renova os fictícios e não toca nos outros
  await sinc.operar(() => {
    banco.apagarAntigos(conf.diasRetencao); banco.limparFotos();
    const comEntregador = banco.entregadores().length ? 'sim' : 'nao';
    if (!conf.proposta || (Date.now() - Number(banco.ajuste('exemplos-em', '0')) < 6 * HORA && banco.ajuste('exemplos-entregador', '') === comEntregador)) return;
    banco.db.exec("DELETE FROM pedidos WHERE json_extract(dados, '$.telefone') LIKE '5190000%'"); encherDeExemplos(banco, abrirCatalogo(banco), marcar); banco.ajustar('exemplos-em', Date.now()); banco.ajustar('exemplos-entregador', comEntregador); app.recarregar();
  });
  if (sinc.velha(24 * HORA)) await sinc.compactar().catch(() => {});
  let olhando = false;
  const relogio = setInterval(async () => { if (olhando || !app.telasAbertas()) return; olhando = true; try { await sinc.acompanhar(); } catch (e) { console.error('Banco:', e.message); } finally { olhando = false; } }, acompanharCada); relogio.unref();

  async function atender(req, res) {
    const caminho = new URL(req.url, 'http://local').pathname, api = caminho.startsWith('/api/');
    try {
      if (/^\/api\/.*\/eventos$/.test(caminho) && req.method === 'GET') { await sinc.acompanhar(); return await visita(req, res); }
      const corpo = await corpoDe(req);
      const r = await sinc.operar(async () => { const rascunho = new Rascunho(); await visita(Object.assign(Readable.from(corpo.length ? [corpo] : []), { method: req.method, url: req.url, headers: req.headers, socket: req.socket }), rascunho); return rascunho; }, api ? 0 : 2000);
      if (req.method === 'POST' && r.status === 200 && /^\/api\/painel\/historico\/(excluir|apagar-dados)$/.test(caminho)) await sinc.compactar();
      res.writeHead(r.status, r.cabecalhos); res.end(r.corpo);
    } catch (e) {
      console.error('Banco:', e.message); if (res.headersSent) return res.end();
      const erro = 'O sistema não respondeu agora. Tente de novo em instantes ou ligue para a farmácia.';
      res.writeHead(503, { 'Content-Type': `${api ? 'application/json' : 'text/plain'}; charset=utf-8`, 'Cache-Control': 'no-store', 'Retry-After': '5' }); res.end(api ? JSON.stringify({ erro }) : erro);
    }
  }
  return { atender, encerrar: () => { clearInterval(relogio); app.encerrar(); } };
}
