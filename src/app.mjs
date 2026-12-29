import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';
import { extname, join } from 'node:path';
import { loja } from './loja.mjs';
import { ErroDeDados, FINAIS, centavos, texto, validarPedido } from './regras.mjs';
import { Conflito, andamento, paraCliente, paraEntregador, paraRepetir } from './banco.mjs';
import { CORREDORES, abrirCatalogo } from './catalogo.mjs';
import { FAIXA, criarBlocos } from './blocos.mjs';
import { eRemedioComReceita } from './triagem.mjs';
import { criarAcesso } from './acesso.mjs';
import { abrirContas, normalizarUsuario } from './contas.mjs';
import { inicioDoDia, relatorio, resumoDoDia } from './relatorio.mjs';
import { medir } from './imagem.mjs';
import { reais, rotulo } from '../public/js/precos.js';
import { chaveBairro } from '../public/js/bairros.js';

const PUBLICO = join(import.meta.dirname, '..', 'public');
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
};
const PARTES = join(import.meta.dirname, '..', 'partes');
const PAGINAS = { '/': 'index', '/produtos': 'produtos', '/finalizar': 'finalizar', '/pedidos': 'pedidos', '/painel': 'painel', '/entregas': 'entregas', '/privacidade': 'privacidade' };
// Precisa estar dentro da página: se vier por arquivo, o navegador cancela a transição na primeira visita.
// O painel manda o entregador para Entregas antes de aparecer: com a transição ligada, o motor do Safari fecha a página
const SEM_TRANSICAO = new Set(['painel.html', 'entregas.html']);
const TRANSICAO = '@media (prefers-reduced-motion: no-preference) { @view-transition { navigation: auto; } }';

const sha = (v) => createHash('sha256').update(v).digest();
const quantos = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const NAO_DEU = { ausente: 'Ninguém atendeu', endereco: 'Endereço não encontrado', recusou: 'Cliente não quis receber', engano: 'Pegou por engano' };
const MOTIVOS = { teste: 'pedido de teste', duplicado: 'pedido repetido', erro: 'lançado por engano' };
// O registro guarda o valor antigo e o novo, campo por campo
const NOMES = { nome: 'nome', marca: 'marca', detalhe: 'apresentação', corredor: 'corredor', preco: 'preço', ativo: 'princípio ativo', registro: 'registro na Anvisa', detentor: 'detentor', receita: 'exige receita', disponivel: 'disponível', termos: 'palavras de busca' };
const mudancas = (a, d) => { const ver = (k, v) => (k === 'preco' ? reais(v) : typeof v === 'boolean' ? (v ? 'sim' : 'não') : v ? `“${v}”` : 'vazio'); return [...Object.keys(NOMES).filter((k) => a[k] !== d[k]).map((k) => `${NOMES[k]} de ${ver(k, a[k])} para ${ver(k, d[k])}`), ...(a.foto !== d.foto ? ['foto trocada'] : []), ...(a.vitrine !== d.vitrine || a.curto !== d.curto ? ['lugar na prateleira'] : [])].join('; '); };
const escapar = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

class Resposta extends Error {
  constructor(status, corpo) { super(corpo.erro); this.status = status; this.corpo = corpo; }
}
const recusar = (status, erro, extra) => { throw new Resposta(status, { erro, ...extra }); };

function carregarArquivos({ proposta, avisoEnvio, diasRetencao = 90 }) {
  const mapa = new Map();
  const trocas = {
    ...loja,
    transicao: TRANSICAO,
    diasRetencao,
    robots: proposta ? 'noindex, nofollow' : 'index, follow',
    avisoProposta: proposta ? 'Proposta de site feita pela Vorcex.' : '',
    // Fora deste computador qualquer pessoa pode abrir o link: quem precisa de remédio não pode achar que pediu
    avisoEnvio: avisoEnvio ? 'Demonstração: este pedido não chega à farmácia.' : ''
  };
  for (const e of readdirSync(PUBLICO, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const caminho = join(e.parentPath, e.name);
    const ext = extname(e.name);
    let corpo = readFileSync(caminho);
    if (ext === '.html') {
      // {{>parte}} inclui um trecho comum; {{dado}} é trocado aqui; o que sobrar é montado a cada visita
      const juntar = (t) => t.replace(/\{\{>(\w+)\}\}/g, (_, k) => juntar(readFileSync(join(PARTES, `${k}.html`), 'utf8'))); // uma parte pode usar outra
      const html = juntar(corpo.toString()).replace(SEM_TRANSICAO.has(e.name) ? '<style>{{transicao}}</style>' : '', '');
      corpo = Buffer.from(html.replace(/\{\{(\w+)\}\}/g, (tudo, k) => (Object.hasOwn(trocas, k) ? escapar(trocas[k] ?? '') : tudo)));
    }
    const texto = ['.html', '.css', '.js', '.svg', '.txt'].includes(ext);
    let br; // comprime só na primeira vez que alguém pede: o site abre mais rápido
    mapa.set(caminho.slice(PUBLICO.length).replaceAll('\\', '/'), {
      corpo, get br() { return texto ? (br ??= brotliCompressSync(corpo)) : null; }, tipo: TIPOS[ext] ?? 'application/octet-stream',
      etag: `"${sha(corpo).toString('base64url').slice(0, 20)}"`,
      cache: ext === '.woff2' || (!proposta && ['.webp', '.png'].includes(ext)) ? 'public, max-age=604800' : 'no-cache'
    });
  }
  return mapa;
}

function limitador(maximo, janelaMs) {
  const contas = new Map();
  setInterval(() => { const t = Date.now(); for (const [k, c] of contas) if (c.fim < t) contas.delete(k); }, janelaMs).unref();
  const pode = (chave) => {
    const t = Date.now();
    const c = contas.get(chave);
    if (!c || c.fim < t) { contas.set(chave, { n: 1, fim: t + janelaMs }); return true; }
    return ++c.n <= maximo;
  };
  pode.devolver = (chave) => { const c = contas.get(chave); if (c) c.n -= 1; };
  return pode;
}

// A conta de tentativas precisa valer para todas as máquinas: fica no banco, sem guardar o endereço de ninguém às claras
function limitadorNoBanco(db, nome, maximo, janelaMs) {
  const id = (chave) => `${nome}:${sha(chave).toString('base64url')}`;
  const pode = (chave) => {
    const t = Date.now(); db.prepare('DELETE FROM limites WHERE fim < ?').run(t);
    return db.prepare('INSERT INTO limites VALUES (?, 1, ?) ON CONFLICT (chave) DO UPDATE SET n = n + 1 RETURNING n').get(id(chave), t + janelaMs).n <= maximo;
  };
  pode.devolver = (chave) => { db.prepare('UPDATE limites SET n = n - 1 WHERE chave = ?').run(id(chave)); };
  return pode;
}

export function criarApp({ banco, conf }) {
  const arquivos = carregarArquivos(conf);
  const catalogo = abrirCatalogo(banco, Date.now, { exigirDados: !conf.proposta });
  const contas = abrirContas(banco, conf.contas);
  const bairros = () => { try { return JSON.parse(banco.ajuste('bairros', '[]')); } catch { return []; } };
  const ajustes = () => ({ faixa: banco.ajuste('faixa', ''), faixaDe: Number(banco.ajuste('faixa-de', '')) || null, faixaAte: Number(banco.ajuste('faixa-ate', '')) || null, horario: banco.ajuste('horario', ''), bairros: bairros() });
  // O aviso do topo só aparece dentro das datas marcadas
  const paraSite = () => { const a = ajustes(), agora = Date.now(); return { ...a, faixa: a.faixa && (!a.faixaDe || a.faixaDe <= agora) && (!a.faixaAte || a.faixaAte > agora) ? a.faixa : '' }; };
  const regrasDoPedido = (balcao) => ({ bairros: bairros(), balcao, pedeReceitaEscrita: (nome) => eRemedioComReceita(nome, catalogo.todos()) });
  const acesso = criarAcesso(banco);
  const blocos = criarBlocos(catalogo, paraSite);
  const ouvintes = new Map(); // canal -> respostas SSE abertas
  const contar = (nome, maximo, janela) => (conf.limitesNoBanco ? limitadorNoBanco(banco.db, nome, maximo, janela) : limitador(maximo, janela));
  const podeCriar = contar('criar', conf.limitePedidos ?? 8, 10 * 60_000);
  const podeEntrar = contar('entrar', 10, 15 * 60_000);
  const podeEntrarConta = contar('conta', 20, 15 * 60_000);
  const podeLer = limitador(600, 5 * 60_000);
  const podeAbrir = contar('abrir', 5, 15 * 60_000);
  const podeAbrirIp = contar('abrir-ip', 20, 15 * 60_000); // rede de celular é dividida por muita gente: o limite por endereço é mais folgado

  const ipDe = (req) => (conf.proxyConfiavel && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress;
  const seguro = (req) => conf.proxyConfiavel && req.headers['x-forwarded-proto'] === 'https';

  function sessao(req) {
    const c = /(?:^|;\s*)painel=([\w-]{20,})/.exec(req.headers.cookie ?? '')?.[1];
    return c ? contas.sessao(c) : null;
  }
  const exigirConta = (req) => sessao(req) ?? recusar(401, 'Entre com seu usuário e sua senha.');

  // Leva o aviso a quem está com a tela aberta nesta máquina. Na nuvem, ele só sai depois de gravado, e vai também para as outras
  const entregar = (canal, dado) => { for (const res of ouvintes.get(canal) ?? []) res.write(`data: ${JSON.stringify(dado)}\n\n`); };
  const emitir = (canal, dado) => { if (!conf.guardarAviso?.(canal, dado)) entregar(canal, dado); };
  function avisar(pedido) {
    for (const [canal, dado] of [['painel', { id: pedido.id }], [`c:${pedido.token}`, {}], [`e:${pedido.tokenEntrega}`, {}], ...(pedido.tipo === 'entrega' ? [['entregas', {}]] : [])]) {
      emitir(canal, dado);
    }
  }
  const transmitir = (canal) => emitir(canal, {});
  // Preço, produto, desconto ou aviso mudou: todas as páginas abertas do site se atualizam
  const avisarLoja = () => { transmitir('loja'); emitir('painel', { loja: true }); };
  const marcar = () => `${catalogo.marca()}|${paraSite().faixa}`;
  let marca = marcar();
  const relogioDescontos = setInterval(() => { const m = marcar(); if (m !== marca) { marca = m; avisarLoja(); } }, 20_000); relogioDescontos.unref();

  const telasPorIp = new Map();
  function ouvir(req, res, canal, valida = () => true, maximo = 30) {
    const ip = ipDe(req), abertas = telasPorIp.get(ip) ?? 0; if (abertas >= 60) recusar(429, 'Muitas telas abertas ao mesmo tempo.');
    const grupo = ouvintes.get(canal) ?? new Set();
    if (grupo.size >= maximo) recusar(429, 'Muitas telas abertas ao mesmo tempo.');
    ouvintes.set(canal, grupo); telasPorIp.set(ip, abertas + 1);
    res.writeHead(200, { ...cabecalhos(req), 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    res.write('retry: 3000\n\n');
    grupo.add(res);
    const pulso = setInterval(() => (valida() ? res.write(': \n\n') : res.end()), 25_000);
    const fim = conf.eventosAte && setTimeout(() => res.end(), conf.eventosAte); // hospedagem com limite de tempo: encerra antes e o navegador liga de novo sozinho
    res.on('close', () => { clearInterval(pulso); clearTimeout(fim); const n = telasPorIp.get(ip) - 1; if (n > 0) telasPorIp.set(ip, n); else telasPorIp.delete(ip); grupo.delete(res); if (!grupo.size) ouvintes.delete(canal); });
  }

  function cabecalhos(req) {
    return {
      'Content-Security-Policy': `default-src 'none'; script-src 'self'; style-src 'self' 'sha256-${sha(TRANSICAO).toString('base64')}'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-src https://www.google.com; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'Cross-Origin-Opener-Policy': 'same-origin',
      ...(conf.proposta || /^\/(pedido|entrega|painel|api|finalizar)/.test(req.url) ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}),
      ...(seguro(req) ? { 'Strict-Transport-Security': 'max-age=31536000' } : {})
    };
  }

  function enviarJson(req, res, status, corpo, extra = {}) {
    res.writeHead(status, { ...cabecalhos(req), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
    res.end(JSON.stringify(corpo));
  }
  function enviarArquivo(req, res, nome) {
    const a = arquivos.get(nome);
    const h = { ...cabecalhos(req), 'Content-Type': a.tipo, 'Cache-Control': a.cache, ETag: a.etag, Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match'] === a.etag) { res.writeHead(304, h); return res.end(); }
    const br = a.br && /\bbr\b/.test(req.headers['accept-encoding'] ?? '');
    const corpo = br ? a.br : a.corpo;
    res.writeHead(200, { ...h, 'Content-Length': corpo.length, ...(br ? { 'Content-Encoding': 'br' } : {}) });
    res.end(req.method === 'HEAD' ? undefined : corpo);
  }

  // Páginas têm trechos com preço e estoque de agora, então são montadas na hora.
  function enviarPagina(req, res, nome, { status = 200, dados = {} } = {}) {
    const html = arquivos.get(nome).corpo.toString().replace(/\{\{(\w+)(?::([\w,-]+))?\}\}/g, (_, k, arg) => (Object.hasOwn(dados, k) ? escapar(dados[k]) : blocos[k]?.(arg, dados) ?? ''));
    const br = /\bbr\b/.test(req.headers['accept-encoding'] ?? '');
    const corpo = br ? brotliCompressSync(html, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }) : Buffer.from(html);
    res.writeHead(status, { ...cabecalhos(req), 'Content-Type': TIPOS['.html'], 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding', 'Content-Length': corpo.length, ...(br ? { 'Content-Encoding': 'br' } : {}) });
    res.end(req.method === 'HEAD' ? undefined : corpo);
  }

  async function lerCorpo(req) {
    // Barra envios de outros sites: a origem precisa ser a nossa e o formato precisa ser JSON.
    let origem;
    try { origem = new URL(req.headers.origin).host; } catch { /* sem origem válida */ }
    if (origem !== req.headers.host) recusar(403, 'Envio recusado.');
    if (!req.headers['content-type']?.startsWith('application/json')) recusar(415, 'Formato não aceito.');
    const partes = [];
    let tamanho = 0;
    for await (const p of req) {
      tamanho += p.length;
      if (tamanho > 32_768) recusar(413, 'Pedido grande demais.');
      partes.push(p);
    }
    try { return JSON.parse(Buffer.concat(partes).toString() || '{}') ?? {}; } catch { return recusar(400, 'Não consegui ler o envio.'); }
  }

  async function lerBytes(req, maximo) {
    let origem; try { origem = new URL(req.headers.origin).host; } catch { /* sem origem válida */ }
    if (origem !== req.headers.host) recusar(403, 'Envio recusado.');
    if (!req.headers['content-type']?.startsWith('image/')) recusar(415, 'Formato não aceito.');
    const partes = []; let tamanho = 0;
    for await (const p of req) { tamanho += p.length; if (tamanho > maximo) recusar(413, 'Foto grande demais.'); partes.push(p); }
    return Buffer.concat(partes);
  }

  const aberto = () => banco.ajuste('aberto', 'sim') === 'sim';
  const achar = (p) => p && !p.anonimo ? p : recusar(404, 'Pedido não encontrado. Confira o link.');
  const conferirVersao = (p, corpo) => { if (corpo.versao !== p.versao) throw new Conflito('O pedido mudou em outra tela.'); };

  async function api(req, res, caminho) {
    const { method } = req;
    const partes = caminho.split('/').slice(2); // depois de /api
    const rota = `${method} ${partes[0]}`;

    if (rota === 'GET loja' && !partes[1]) return enviarJson(req, res, 200, { aberto: aberto(), faixa: paraSite().faixa || FAIXA, entrega: { bairros: bairros() }, corredores: CORREDORES, produtos: catalogo.todos() });
    if (rota === 'GET loja' && partes[1] === 'eventos') { if (conf.semAvisosDaLoja) { res.writeHead(204, cabecalhos(req)); return res.end(); } return ouvir(req, res, 'loja', undefined, 2000); }
    if (rota === 'GET demonstracao') {
      // Só na demonstração, e só para quem abre no próprio computador (ou com MOSTRAR_SENHA=sim).
      const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '') && /^(::1|(::ffff:)?127\.)/.test(req.socket.remoteAddress ?? '');
      return enviarJson(req, res, 200, conf.proposta && ((local && !conf.proxyConfiavel) || conf.mostrarSenha) ? { contas: contas.iniciais().map(({ papel, nome, usuario, senha }) => ({ papel, nome, usuario, senha })) } : {});
    }

    if (rota === 'POST pedidos' && partes.length === 1) {
      const corpo = await lerCorpo(req), chave = typeof corpo.chave === 'string' && /^[\w-]{16,64}$/.test(corpo.chave) ? corpo.chave : null;
      const responder = (p, status) => enviarJson(req, res, status, { token: p.token, codigo: p.codigo, acesso: acesso.criar(p.token) });
      const feito = chave && banco.porChave(chave); if (feito && !feito.anonimo) return responder(feito, 200); // a primeira tentativa já valeu
      if (!aberto()) recusar(409, 'Os pedidos pelo site estão pausados agora. Ligue ou chame no WhatsApp.');
      const dados = validarPedido(corpo, catalogo.achar, regrasDoPedido(false));
      if (corpo.vistoTaxa !== undefined && dados.tipo === 'entrega' && corpo.vistoTaxa !== dados.taxaPrevista) recusar(409, 'A regra de entrega do seu bairro mudou. Confira o resumo e confirme de novo.', { precos: true });
      // Se um preço ou desconto mudou enquanto a sacola estava aberta, o cliente confere antes
      if (Number.isInteger(corpo.visto) && dados.estimado !== null && corpo.visto !== dados.estimado) recusar(409, `O total mudou para ${reais(dados.estimado)}. Confira a sacola e confirme de novo.`, { precos: true });
      if (!podeCriar(ipDe(req))) recusar(429, 'Muitos pedidos seguidos deste aparelho. Aguarde alguns minutos ou ligue para a farmácia.');
      const p = banco.criar(dados, 'site', undefined, chave);
      avisar(p);
      return responder(p, 201);
    }

    if (partes[0] === 'pedidos' && partes[1]) {
      if (!podeLer(ipDe(req))) recusar(429, 'Muitas consultas seguidas. Aguarde um pouco.');
      const p = achar(banco.porToken(partes[1]));
      const liberado = acesso.confere(p.token, req.headers['x-acesso']);
      if (method === 'GET' && !partes[2]) return enviarJson(req, res, 200, liberado ? paraCliente(p) : andamento(p));
      if (method === 'GET' && partes[2] === 'repetir') return liberado ? enviarJson(req, res, 200, paraRepetir(p, liberado === 'dono')) : recusar(403, 'Confirme o final do telefone para copiar este pedido.');
      if (method === 'POST' && partes[2] === 'abrir') {
        const corpo = await lerCorpo(req), limite = `abrir:${p.token}`, ip = `abrir-ip:${ipDe(req)}`;
        if (FINAIS.includes(p.status) && Date.now() - p.atualizado > 7 * 86_400_000) recusar(410, 'Este link expirou. Ligue para a farmácia se precisar dos detalhes.');
        if (!podeAbrir(limite) || !podeAbrirIp(ip)) recusar(429, 'Muitas tentativas. Aguarde 15 minutos ou ligue para a farmácia.');
        if (typeof corpo.final !== 'string' || corpo.final !== p.telefone.slice(-4)) recusar(403, 'Esses números não conferem com o telefone do pedido.');
        podeAbrir.devolver(limite); podeAbrirIp.devolver(ip);
        return enviarJson(req, res, 200, { acesso: liberado ? req.headers['x-acesso'] : acesso.criar(p.token, 'visita'), pedido: paraCliente(p) });
      }
      if (method === 'GET' && partes[2] === 'eventos') return ouvir(req, res, `c:${p.token}`);
      if (method === 'POST' && ['aprovar', 'cancelar'].includes(partes[2])) {
        const corpo = await lerCorpo(req);
        if (!liberado) recusar(403, 'Confirme o final do telefone para mexer neste pedido.');
        // o cliente aprova exatamente os itens, a taxa e o total que viu na tela
        if (partes[2] === 'aprovar' && (corpo.total !== p.total || corpo.versao !== p.versao)) throw new Conflito('O valor mudou. Confira de novo.');
        const novo = banco.passar(p, partes[2] === 'aprovar' ? 'separando' : 'cancelado', 'cliente');
        avisar(novo);
        return enviarJson(req, res, 200, paraCliente(novo));
      }
    }

    if (partes[0] === 'entrega' && partes[1]) {
      if (!podeLer(ipDe(req))) recusar(429, 'Muitas consultas seguidas. Aguarde um pouco.');
      const p = achar(banco.porTokenEntrega(partes[1]));
      if (p.tipo !== 'entrega') recusar(404, 'Pedido não encontrado. Confira o link.');
      if (method === 'GET' && !partes[2]) return enviarJson(req, res, 200, paraEntregador(p));
      if (method === 'GET' && partes[2] === 'eventos') return ouvir(req, res, `e:${p.tokenEntrega}`);
      if (method === 'POST' && partes[2] === 'passar') {
        const novo = banco.passar(p, (await lerCorpo(req)).para, 'entregador');
        avisar(novo);
        return enviarJson(req, res, 200, paraEntregador(novo));
      }
    }

    if (rota === 'POST entrar') {
      const corpo = await lerCorpo(req), ip = `ip:${ipDe(req)}`, conta = `conta:${normalizarUsuario(corpo.usuario).slice(0, 100)}`;
      // Conta antes de conferir (para tentativas ao mesmo tempo não furarem o limite) e devolve se a senha estiver certa
      if (!podeEntrar(ip) || !podeEntrarConta(conta)) recusar(429, 'Muitas tentativas. Aguarde 15 minutos.');
      const r = await contas.entrar(corpo.usuario, corpo.senha);
      if (!r) recusar(401, 'Usuário ou senha incorretos.');
      podeEntrar.devolver(ip); podeEntrarConta.devolver(conta);
      return enviarJson(req, res, 200, { conta: r.conta }, {
        'Set-Cookie': `painel=${r.chave}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${contas.horas * 3600}${seguro(req) ? '; Secure' : ''}`
      });
    }
    if (partes[0] === 'painel') return painel(req, res, partes.slice(1));
    if (partes[0] === 'entregas') return entregas(req, res, partes.slice(1));
    recusar(404, 'Não encontrado.');
  }

  const numero = (v) => (/^\d{1,12}$/.test(v ?? '') ? Number(v) : recusar(404, 'Não encontrado.'));
  // ---- Entregas ----
  // Só para conta de entregador. Cada pessoa vê o que está na loja para levar e o que saiu com ela.
  async function entregas(req, res, [alvo, acao]) {
    const { method } = req, eu = exigirConta(req).conta; if (eu.papel !== 'entrega') recusar(403, 'Esta tela é da conta de entregador.');
    if (method === 'GET' && !alvo) return enviarJson(req, res, 200, { conta: eu, trocarSenha: (eu.inicial && !conf.proposta) || eu.provisoria, agora: Date.now(), demonstracao: Boolean(conf.proposta), ...banco.entregasDe(eu, inicioDoDia()) });
    if (method === 'GET' && alvo === 'eventos') return ouvir(req, res, 'entregas', () => sessao(req)?.conta.papel === 'entrega');
    if (method !== 'POST' || !['pegar', 'entreguei', 'devolver'].includes(acao)) recusar(404, 'Não encontrado.');
    const corpo = await lerCorpo(req), p = achar(banco.porId(numero(alvo)));
    const novo = acao === 'pegar' ? banco.pegar(p, eu) : acao === 'entreguei' ? banco.entregar(p, eu) : banco.devolver(p, eu, Object.hasOwn(NAO_DEU, corpo.motivo) ? NAO_DEU[corpo.motivo] : recusar(422, 'Escolha o que aconteceu.'));
    avisar(novo); return enviarJson(req, res, 200, { ok: true });
  }

  // ---- Painel ----
  // Tudo aqui exige entrada. O que é só do dono passa por exigirDono: esconder o botão na tela não basta.
  async function painel(req, res, [area, alvo, acao]) {
    const { method } = req, s = exigirConta(req), eu = s.conta, responder = (corpo, status = 200, extra) => enviarJson(req, res, status, corpo, extra);
    const exigirDono = () => { if (eu.papel !== 'dono') recusar(403, 'Só o dono pode fazer isso.'); };
    const anotar = (t) => banco.registrar(eu.nome, t);
    // Entregador não entra aqui: só sai da conta e troca a própria senha
    if (eu.papel === 'entrega' && !(method === 'POST' && ['sair', 'senha'].includes(area))) recusar(403, 'Sua conta é de entregador. Abra a tela Entregas.');

    if (method === 'GET') {
      const agora = Date.now(), url = new URL(req.url, 'http://local');
      if (!area) { const { vendido, ...hoje } = resumoDoDia(banco, agora); return responder({ conta: eu, trocarSenha: (eu.inicial && !conf.proposta) || eu.provisoria, aberto: aberto(), agora, hoje: { ...(eu.papel === 'dono' ? { ...hoje, vendido } : hoje), arquivados: banco.arquivadosDesde(inicioDoDia()) }, demonstracao: Boolean(conf.proposta), entregadores: banco.entregadores(), bairros: bairros(), pedidos: banco.doPainel(inicioDoDia()) }); }
      if (area === 'eventos') return ouvir(req, res, 'painel', () => ['dono', 'equipe'].includes(sessao(req)?.conta.papel));
      if (area === 'produtos') { if (alvo && acao === 'versoes') { exigirDono(); return responder({ versoes: catalogo.versoes(alvo) }); } return responder({ corredores: CORREDORES.map(({ id, nome }) => ({ id, nome })), produtos: catalogo.doPainel(), deVerdade: !conf.proposta }); }
      if (area === 'historico') {
        const dias = [1, 7, 30, 90].includes(Number(url.searchParams.get('dias'))) ? Number(url.searchParams.get('dias')) : 7;
        const limite = url.searchParams.get('tudo') === '1' && eu.papel === 'dono' ? 20_000 : 1000, finais = banco.finais(inicioDoDia() - (dias - 1) * 86_400_000, agora + 1, limite);
        return responder({ cortado: finais.length === limite, pedidos: finais.map((p) => ({ id: p.id, criado: p.criado, pagamento: p.pagamento ?? null, anonimo: Boolean(p.anonimo), unidades: p.itens.reduce((s, i) => s + (i.falta ? 0 : i.qtd), 0), codigo: p.codigo, status: p.status, tipo: p.tipo, total: p.total, em: p.atualizado, nome: p.nome ?? 'Dados apagados', telefone: p.telefone, itens: p.itens.map((i) => `${i.qtd} × ${i.nome}`) })) });
      }
      exigirDono();
      if (area === 'resumo') { const p = url.searchParams.get('periodo'); return responder(relatorio(banco, ['7', '30'].includes(p) ? p : 'hoje', agora)); }
      if (area === 'descontos') return responder({ descontos: catalogo.descontos() });
      if (area === 'contas') return responder({ contas: contas.lista(), registros: banco.registros() });
      if (area === 'ajustes') return responder(ajustes());
    }
    if (method !== 'POST') recusar(404, 'Não encontrado.');

    if (area === 'fotos') {
      exigirDono(); const bytes = await lerBytes(req, 1_500_000), m = medir(bytes);
      if (!m || m.l < 40 || m.a < 40 || m.l > 2000 || m.a > 2000) recusar(422, 'Use uma foto JPG, PNG ou WebP.', { campo: 'foto' });
      return responder({ foto: `/foto/${banco.guardarFoto(bytes, m)}` }, 201);
    }
    const corpo = await lerCorpo(req);
    if (area === 'sair') { contas.sair(s.chave); return responder({ ok: true }, 200, { 'Set-Cookie': 'painel=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0' }); }
    if (area === 'senha') {
      const conta = `troca:${eu.id}`; if (!podeEntrarConta(conta)) recusar(429, 'Muitas tentativas. Aguarde 15 minutos.');
      await contas.trocarMinha(s, corpo.atual, corpo.nova); podeEntrarConta.devolver(conta); anotar('Trocou a própria senha'); return responder({ ok: true });
    }
    if (area === 'aberto') {
      if (typeof corpo.aberto !== 'boolean') recusar(422, 'Valor inválido.');
      banco.ajustar('aberto', corpo.aberto ? 'sim' : 'nao'); anotar(corpo.aberto ? 'Voltou a receber pedidos pelo site' : 'Pausou os pedidos pelo site'); avisarLoja();
      return responder({ aberto: aberto() });
    }
    if (area === 'arquivar') { const n = banco.arquivar(); if (n) anotar(`Tirou ${quantos(n, 'concluído', 'concluídos')} do quadro`); transmitir('painel'); return responder({ tirados: n }); }

    if (area === 'pedidos' && !alvo) { const p = banco.criar(validarPedido(corpo, catalogo.achar, regrasDoPedido(true)), 'balcao', eu.nome); avisar(p); return responder(p, 201); }
    if (area === 'pedidos') {
      const p = achar(banco.porId(numero(alvo))); conferirVersao(p, corpo);
      if (acao === 'receita') {
        if (!eu.crf) recusar(403, 'Só o farmacêutico pode conferir a receita.');
        if (!['conferida', 'pendente', 'recusada'].includes(corpo.resultado)) recusar(422, 'Escolha o resultado da conferência.');
        const nota = texto(corpo.nota, 'nota', { min: corpo.resultado === 'conferida' ? 0 : 3, max: 200, rotulo: 'Motivo' }), novo = banco.conferirReceita(p, corpo.resultado, nota, eu);
        anotar(`Receita do pedido ${p.codigo}: ${corpo.resultado}`); avisar(novo); return responder(novo);
      }
      if (acao === 'orientado') { const novo = banco.orientar(p, eu.nome); avisar(novo); return responder(novo); }
      if (acao === 'triagem') { if (typeof corpo.receita !== 'boolean') recusar(422, 'Responda sim ou não.'); if (corpo.item !== undefined && !Number.isInteger(corpo.item)) recusar(422, 'Escolha o item.'); const novo = banco.triar(p, corpo.receita, eu.nome, corpo.item ?? null); avisar(novo); return responder(novo); }
      if (acao === 'link') { const rua = corpo.qual === 'entregador', novo = banco.trocarLink(p, rua ? 'entregador' : 'cliente'); anotar(`Trocou o link ${rua ? 'do entregador' : 'do cliente'} no pedido ${p.codigo}`); for (const r of ouvintes.get(rua ? `e:${p.tokenEntrega}` : `c:${p.token}`) ?? []) r.end(); avisar(novo); return responder(novo); }
      const novo = acao === 'orcamento' ? banco.orcar(p, corpo, eu.nome) : acao === 'passar' ? banco.passar(p, corpo.para, 'balcao', eu.nome) : recusar(404, 'Não encontrado.');
      avisar(novo); return responder(novo);
    }
    // Funcionário pode avisar que acabou ou que chegou. Preço, nome e o resto são do dono.
    if (area === 'produtos' && acao === 'disponivel') {
      if (typeof corpo.disponivel !== 'boolean') recusar(422, 'Valor inválido.');
      const p = catalogo.disponibilizar(alvo, corpo.disponivel); anotar(`${p.nome}: ${p.disponivel ? 'disponível' : 'em falta'}`); avisarLoja(); return responder(p);
    }

    exigirDono();
    if (area === 'produtos') {
      const antes = alvo && !acao && catalogo.doPainel().find((x) => x.slug === alvo); let p;
      if (!alvo) { p = catalogo.criar(corpo); anotar(`Criou o produto ${p.nome}`); }
      else if (!acao) { p = catalogo.editar(alvo, corpo, eu.nome); if (antes.publicado !== p.publicado) anotar(`${p.nome}: ${p.publicado ? 'publicado no site' : 'virou rascunho'}`); const m = mudancas(antes, p); if (m) anotar(`${antes.nome}: ${m}`); }
      else if (acao === 'excluir') { p = catalogo.excluir(alvo); anotar(`Excluiu o produto ${p.nome}`); p = { slug: p.slug, nome: p.nome }; }
      else if (acao === 'restaurar') { p = catalogo.restaurar(alvo); anotar(`Trouxe de volta ${p.nome}`); }
      else recusar(404, 'Não encontrado.');
      avisarLoja(); return responder(p, alvo ? 200 : 201);
    }
    if (area === 'descontos') {
      let d; const id = alvo && numero(alvo);
      if (acao === 'ligar') { if (typeof corpo.ativo !== 'boolean') recusar(422, 'Valor inválido.'); d = catalogo.ligarDesconto(id, corpo.ativo); anotar(`${corpo.ativo ? 'Ligou' : 'Pausou'} o desconto "${d.nome}"`); }
      else if (acao === 'excluir') { d = catalogo.excluirDesconto(id); anotar(`Excluiu o desconto "${rotulo(d)}"`); }
      else if (!acao) { d = catalogo.salvarDesconto(id || null, corpo); anotar(`${id ? 'Editou' : 'Criou'} o desconto "${d.nome}" em ${quantos(d.produtos.length, 'produto', 'produtos')}`); }
      else recusar(404, 'Não encontrado.');
      avisarLoja(); return responder(d, id ? 200 : 201);
    }
    if (area === 'historico' && alvo === 'excluir') {
      if (!Array.isArray(corpo.ids) || !corpo.ids.length || corpo.ids.length > 1000 || !corpo.ids.every(Number.isInteger)) recusar(422, 'Escolha os pedidos.');
      const motivo = MOTIVOS[corpo.motivo] ?? recusar(422, 'Diga por que excluir.', { campo: 'motivo' });
      const codigos = banco.excluirFinais(corpo.ids); if (codigos.length) anotar(`Excluiu ${quantos(codigos.length, 'pedido', 'pedidos')} (${motivo}): ${codigos.slice(0, 12).join(', ')}${codigos.length > 12 ? '…' : ''}`);
      transmitir('painel'); return responder({ excluidos: codigos.length });
    }
    if (area === 'historico' && alvo === 'apagar-dados') {
      if (!Array.isArray(corpo.ids) || !corpo.ids.length || corpo.ids.length > 1000 || !corpo.ids.every(Number.isInteger)) recusar(422, 'Escolha os pedidos.');
      const codigos = banco.apagarDados(corpo.ids); if (codigos.length) anotar(`Apagou os dados do cliente em ${quantos(codigos.length, 'pedido', 'pedidos')}: ${codigos.slice(0, 12).join(', ')}${codigos.length > 12 ? '…' : ''}`);
      transmitir('painel'); return responder({ apagados: codigos.length });
    }
    if (area === 'contas') {
      let c; const id = alvo && numero(alvo);
      if (!alvo) { c = await contas.criar(corpo, eu.nome); anotar(`Criou a conta de ${c.nome}${c.crf ? `, com CRF ${c.crf} conferido` : ''}`); }
      else if (acao === 'excluir') { c = contas.excluir(id, eu.id); anotar(`Excluiu a conta de ${c.nome}`); }
      else if (!acao) { const tinha = contas.lista().find((x) => x.id === id)?.crf ?? ''; c = await contas.mudar(id, corpo, eu.id, eu.nome); anotar(`Mudou a conta de ${c.nome}${corpo.senha ? ' (nova senha)' : ''}`); if (tinha !== c.crf) anotar(c.crf ? `${c.nome}: CRF ${c.crf} conferido, pode conferir receita` : `${c.nome}: habilitação ${tinha} retirada, não confere mais receita`); }
      else recusar(404, 'Não encontrado.');
      transmitir('painel'); transmitir('entregas'); return responder(c, alvo ? 200 : 201);
    }
    if (area === 'ajustes') {
      const era = ajustes(); banco.ajustar('faixa', texto(corpo.faixa, 'faixa', { max: 90, rotulo: 'Aviso do topo' })); banco.ajustar('horario', texto(corpo.horario, 'horario', { max: 120, rotulo: 'Horário' }));
      const data = (v, campo) => (v == null ? '' : Number.isInteger(v) && v > 0 && v < 4e12 ? v : recusar(422, 'Confira a data.', { campo })), de = data(corpo.faixaDe, 'faixaDe'), ate = data(corpo.faixaAte, 'faixaAte'); if (de && ate && ate <= de) recusar(422, 'O fim precisa ser depois do começo.', { campo: 'faixaAte' }); banco.ajustar('faixa-de', de); banco.ajustar('faixa-ate', ate);
      if (corpo.bairros !== undefined) { if (!Array.isArray(corpo.bairros) || corpo.bairros.length > 80) recusar(422, 'Use até 80 bairros.', { campo: 'bairros' }); const l = corpo.bairros.map((b) => ({ nome: texto(b?.nome, 'bairros', { min: 2, max: 60, rotulo: 'Bairro' }), taxa: centavos(b?.taxa, 'bairros') })); if (new Set(l.map((b) => chaveBairro(b.nome))).size !== l.length) recusar(422, 'Há um bairro repetido na lista.', { campo: 'bairros' }); banco.ajustar('bairros', JSON.stringify(l)); }
      const sera = ajustes(), txt = (l) => l.map((b) => `${b.nome} ${b.taxa ? reais(b.taxa) : 'sem taxa'}`).join(', ') || 'lista vazia', mudou = [era.faixa !== sera.faixa ? 'aviso do topo' : '', era.faixaDe !== sera.faixaDe || era.faixaAte !== sera.faixaAte ? 'datas do aviso' : '', era.horario !== sera.horario ? `horário de “${era.horario || 'vazio'}” para “${sera.horario || 'vazio'}”` : '', txt(era.bairros ?? []) !== txt(sera.bairros ?? []) ? `bairros de [${txt(era.bairros ?? [])}] para [${txt(sera.bairros ?? [])}]` : ''].filter(Boolean).join('; '); if (mudou) anotar(`Loja e entrega: ${mudou}`.slice(0, 600)); avisarLoja(); return responder(ajustes());
    }
    recusar(404, 'Não encontrado.');
  }

  const servidor = createServer(async (req, res) => {
    try {
      const caminho = new URL(req.url, 'http://local').pathname;
      if (caminho.startsWith('/api/')) return await api(req, res, caminho);
      if (!['GET', 'HEAD'].includes(req.method)) recusar(405, 'Método não aceito.');
      if (Object.hasOwn(PAGINAS, caminho)) return enviarPagina(req, res, `/${PAGINAS[caminho]}.html`);
      if (/^\/pedido\/[\w-]{10,40}$/.test(caminho)) return enviarPagina(req, res, '/pedido.html');
      const produto = catalogo.achar(/^\/produto\/([\w-]{2,80})$/.exec(caminho)?.[1]);
      if (produto) return enviarPagina(req, res, '/produto.html', { dados: { nomeProduto: `${produto.nome}, ${produto.detalhe}`, slug: produto.slug } });
      if (/^\/entrega\/[\w-]{10,40}$/.test(caminho)) return enviarPagina(req, res, '/entrega.html');
      const foto = /^\/foto\/([\w-]{16,40})$/.exec(caminho)?.[1], f = foto && banco.foto(foto);
      if (f) { res.writeHead(200, { ...cabecalhos(req), 'Content-Type': f.tipo, 'Content-Length': f.dados.length, 'Cache-Control': 'public, max-age=31536000, immutable' }); return res.end(req.method === 'HEAD' ? undefined : f.dados); }
      if (caminho === '/robots.txt') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end(conf.proposta ? 'User-agent: *\nDisallow: /\n' : 'User-agent: *\nDisallow: /painel\nDisallow: /entregas\nDisallow: /api\n'); }
      if (!caminho.endsWith('.html') && arquivos.has(caminho)) return enviarArquivo(req, res, caminho);
      return enviarPagina(req, res, '/404.html', { status: 404 });
    } catch (e) {
      if (res.headersSent) return res.end();
      if (e instanceof Resposta) return enviarJson(req, res, e.status, e.corpo, e.status === 413 ? { Connection: 'close' } : {});
      if (e instanceof ErroDeDados) return enviarJson(req, res, 422, { erro: e.message, campo: e.campo });
      if (e instanceof Conflito) return enviarJson(req, res, 409, { erro: e.message });
      console.error('Erro inesperado:', e.message); // sem dados do cliente no registro
      return enviarJson(req, res, 500, { erro: 'Algo falhou do nosso lado. Tente de novo ou ligue para a farmácia.' });
    }
  });
  servidor.requestTimeout = 15_000;
  Object.assign(servidor, { entregarAviso: entregar, recarregar: () => catalogo.recarregar(), telasAbertas: () => ouvintes.size });
  servidor.encerrar = () => { clearInterval(relogioDescontos); for (const g of ouvintes.values()) for (const r of g) r.end(); servidor.close(); servidor.closeAllConnections(); };
  return servidor;
}
