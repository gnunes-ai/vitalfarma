import { readFileSync } from 'node:fs';
import { PRODUTOS, VITRINE } from './produtos.mjs';
import { centavos, ErroDeDados, texto } from './regras.mjs';
import { medir } from './imagem.mjs';
import { Conflito } from './banco.mjs';
import { rotulo, totalDe } from '../public/js/precos.js';

export const CORREDORES = [
  { id: 'remedios', nome: 'Remédios', titulo: 'Remédios', destaque: 'dorflex-36' },
  { id: 'vitaminas', nome: 'Vitaminas', titulo: 'Vitaminas e minerais', destaque: 'centrum-essentials-mulher-60' },
  { id: 'higiene', nome: 'Higiene', titulo: 'Higiene e cuidado diário', destaque: 'listerine-cool-mint-500' },
  { id: 'cabelos', nome: 'Cabelos', titulo: 'Cabelos', destaque: 'seda-liso-perfeito-325' },
  { id: 'pele', nome: 'Pele', titulo: 'Pele e proteção solar', destaque: 'nivea-creme-lata-56' },
  { id: 'bebe', nome: 'Bebê', titulo: 'Mamãe e bebê', destaque: 'pampers-confort-sec-m-70' },
  { id: 'curativos', nome: 'Primeiros socorros', titulo: 'Primeiros socorros', destaque: 'band-aid-transparente-40' },
  { id: 'conveniencia', nome: 'Conveniência', titulo: 'Conveniência', destaque: 'trident-menta-25g' }
];
const SAUDE = ['remedios', 'vitaminas'];
const simplificar = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const inteiro = (v, campo, min, max, erro) => { if (!Number.isInteger(v) || v < min || v > max) throw new ErroDeDados(campo, erro); return v; };

// O catálogo vive no banco. src/produtos.mjs só serve para a primeira carga.
export function abrirCatalogo(banco, relogio = Date.now, { exigirDados = false } = {}) {
  const { db } = banco, CAMPOS = ['nome', 'marca', 'detalhe', 'corredor', 'preco', 'ativo', 'termos', 'receita', 'disponivel', 'foto', 'vitrine', 'curto', 'registro', 'detentor', 'publicado'];
  const tem = new Set(db.prepare('PRAGMA table_info(catalogo)').all().map((c) => c.name));
  for (const [c, tipo] of [['registro', "TEXT NOT NULL DEFAULT ''"], ['detentor', "TEXT NOT NULL DEFAULT ''"], ['publicado', 'INTEGER NOT NULL DEFAULT 1'], ['versao', 'INTEGER NOT NULL DEFAULT 1']]) if (!tem.has(c)) db.exec(`ALTER TABLE catalogo ADD COLUMN ${c} ${tipo}`);
  db.exec('CREATE TABLE IF NOT EXISTS catalogo_versoes (slug TEXT NOT NULL, versao INTEGER NOT NULL, dados TEXT NOT NULL, quem TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (slug, versao))');
  if (!db.prepare('SELECT 1 FROM catalogo LIMIT 1').get()) banco.transacao(() => {
    const antigos = banco.produtosAntigos(), por = db.prepare(`INSERT INTO catalogo (slug, ${CAMPOS.join(', ')}, ordem, atualizado) VALUES (?, ${CAMPOS.map(() => '?').join(', ')}, ?, ?)`);
    PRODUTOS.forEach((p, n) => { const v = VITRINE.find(([s]) => s === p.slug), m = antigos.get(p.slug); por.run(p.slug, p.nome, p.marca, p.detalhe, p.corredor, m?.preco ?? p.preco, p.ativo ?? '', p.termos ?? '', p.receita ? 1 : 0, m && !m.disponivel ? 0 : 1, p.receita ? null : `/img/p/${p.slug}.webp`, v?.[1] ?? null, v?.[2] ?? '', '', '', 1, v ? VITRINE.indexOf(v) : 1000 + n, relogio()); });
  });
  let mapa, descontos;
  const recarregar = () => {
    descontos = db.prepare('SELECT * FROM descontos ORDER BY id DESC').all().map((d) => ({ ...d, ativo: Boolean(d.ativo), produtos: db.prepare('SELECT slug FROM desconto_produtos WHERE desconto = ?').all(d.id).map((x) => x.slug) }));
    const doProduto = new Map(descontos.flatMap((d) => d.produtos.map((s) => [s, d])));
    mapa = new Map(db.prepare('SELECT * FROM catalogo WHERE apagado = 0 ORDER BY rowid').all().map((p) => [p.slug, { ...p, receita: Boolean(p.receita), disponivel: Boolean(p.disponivel), publicado: Boolean(p.publicado), regra: doProduto.get(p.slug) }]));
  };
  recarregar();
  const situacao = (d) => (!d.ativo ? 'pausado' : d.fim && d.fim <= relogio() ? 'encerrado' : d.inicio && d.inicio > relogio() ? 'agendado' : 'valendo');
  // O que o site mostra: sem campos internos, e com o desconto só enquanto ele vale
  const publico = (p) => {
    if (!p) return undefined; const { slug, nome, marca, detalhe, corredor, preco, ativo, termos, receita, disponivel, foto, regra: d } = p, r = { slug, nome, marca, detalhe, corredor, preco, disponivel, foto: receita ? null : foto };
    if (ativo) r.ativo = ativo; if (p.registro) r.registro = p.registro; if (p.detentor) r.detentor = p.detentor; if (termos) r.termos = termos; if (receita) r.receita = true;
    if (d && !receita && situacao(d) === 'valendo') { const x = { tipo: d.tipo, fim: d.fim }; for (const k of ['leve', 'pague', 'minimo', 'porcento', 'valor']) if (d[k] !== null) x[k] = d[k]; if (totalDe(preco, 50, x) < preco * 50) r.desconto = x; }
    return r;
  };
  // Rascunho não existe para o site: nem na lista, nem na busca, nem no pedido
  // No site de verdade, remédio com dado obrigatório faltando também fica fora, mesmo marcado como publicado
  const faltam = (p) => (p.corredor !== 'remedios' ? [] : [['ativo', 'princípio ativo'], ['registro', 'registro na Anvisa'], ['detentor', 'detentor do registro']].filter(([k]) => !String(p[k] ?? '').trim()).map(([, n]) => n));
  const noSite = (p) => (p?.publicado && !(exigirDados && faltam(p).length) ? p : undefined);
  const achar = (slug) => (typeof slug === 'string' ? publico(noSite(mapa.get(slug))) : undefined);
  const doPainelUm = (slug) => { const { regra, apagado, ...p } = mapa.get(slug); return { ...p, desconto: publico({ ...p, regra })?.desconto ?? null, descontoId: regra?.id ?? null, faltam: faltam(p), noAr: Boolean(noSite(p)) }; };
  // Duas pessoas no mesmo produto: quem salva por último precisa ter visto o que está valendo agora
  const conferirVersao = (atual, versao) => { if (versao !== atual.versao) throw new Conflito(`Outra pessoa mudou "${atual.nome}" agora. Confira os valores atuais antes de salvar.`); };
  const guardarAntes = (atual, quem) => { db.prepare('INSERT OR REPLACE INTO catalogo_versoes VALUES (?, ?, ?, ?, ?)').run(atual.slug, atual.versao, JSON.stringify(Object.fromEntries(CAMPOS.map((k) => [k, atual[k]]))), quem, relogio()); db.prepare('DELETE FROM catalogo_versoes WHERE slug = ? AND versao <= ?').run(atual.slug, atual.versao - 10); };
  const existir = (slug) => mapa.get(typeof slug === 'string' ? slug : '') ?? (() => { throw new ErroDeDados('', 'Produto não encontrado.'); })();
  const medidas = new Map();

  function validar(c, atual) {
    const corredor = CORREDORES.some((x) => x.id === c.corredor) ? c.corredor : (() => { throw new ErroDeDados('corredor', 'Escolha o corredor.'); })();
    const receita = c.receita === true, preco = centavos(c.preco, 'preco'); if (!preco) throw new ErroDeDados('preco', 'Coloque um preço maior que zero.');
    if (receita && corredor !== 'remedios') throw new ErroDeDados('corredor', 'Produto com receita fica no corredor Remédios.');
    if (c.foto != null && c.foto !== atual?.foto && !(typeof c.foto === 'string' && db.prepare('SELECT 1 FROM fotos WHERE id = ?').get(/^\/foto\/([\w-]{16,40})$/.exec(c.foto)?.[1] ?? ''))) throw new ErroDeDados('foto', 'Envie a foto de novo.');
    const foto = c.foto ?? null, vitrine = c.vitrine == null || receita || !foto ? null : typeof c.vitrine === 'number' && c.vitrine >= .2 && c.vitrine <= 1 ? c.vitrine : (() => { throw new ErroDeDados('vitrine', 'Escolha o tamanho na prateleira.'); })();
    const registro = texto(c.registro, 'registro', { max: 20, rotulo: 'Registro na Anvisa' }), detentor = texto(c.detentor, 'detentor', { max: 80, rotulo: 'Detentor do registro' }), remedio = corredor === 'remedios', publicado = c.publicado === false ? 0 : 1;
    if (registro && !/^[\d.\-/ ]{9,20}$/.test(registro)) throw new ErroDeDados('registro', 'O registro na Anvisa tem só números, com ou sem pontos.');
    // Medicamento novo só vai ao ar com princípio ativo; no site de verdade, também com registro e detentor
    if (remedio && publicado && !atual?.publicado) for (const [k, v, n] of [['ativo', c.ativo, 'o princípio ativo'], ...(exigirDados ? [['registro', registro, 'o registro na Anvisa'], ['detentor', detentor, 'o detentor do registro']] : [])]) if (!String(v ?? '').trim()) throw new ErroDeDados(k, `Remédio: preencha ${n} ou salve como rascunho.`);
    return { registro: remedio ? registro : '', detentor: remedio ? detentor : '', publicado, nome: texto(c.nome, 'nome', { min: 2, max: 90, rotulo: 'Nome' }), marca: texto(c.marca, 'marca', { max: 50, rotulo: 'Marca' }), detalhe: texto(c.detalhe, 'detalhe', { min: 1, max: 70, rotulo: 'Apresentação' }), corredor, preco, ativo: texto(c.ativo, 'ativo', { max: 120, rotulo: 'Princípio ativo' }), termos: SAUDE.includes(corredor) ? '' : texto(c.termos, 'termos', { max: 160, rotulo: 'Palavras de busca' }), receita: receita ? 1 : 0, disponivel: c.disponivel === false ? 0 : 1, foto, vitrine, curto: texto(c.curto, 'curto', { max: 22, rotulo: 'Nome na etiqueta' }) };
  }
  function conferirPreco(d, p, preco = p.preco) {
    const n = d.tipo === 'pacote' ? d.leve : 1, valor = d.tipo === 'preco' || d.tipo === 'pacote' ? d.valor : null;
    if (valor !== null && valor >= preco * n) throw new ErroDeDados('valor', `Para "${p.nome}", o desconto precisa ficar abaixo de ${(preco * n / 100).toFixed(2).replace('.', ',')}.`);
  }
  return {
    achar, situacao, recarregar,
    todos: () => [...mapa.values()].filter(noSite).map(publico),
    doPainel: () => [...mapa.keys()].map(doPainelUm), doPainelUm,
    vitrine: () => [...mapa.values()].filter((p) => noSite(p) && p.vitrine && p.foto && p.corredor !== 'remedios').sort((a, b) => a.ordem - b.ordem).map((p) => ({ ...publico(p), vitrine: p.vitrine, curto: p.curto || p.nome, medidas: medidasDe(p.foto) })),
    criar(corpo) {
      const p = validar(corpo), base = simplificar(`${p.nome} ${p.detalhe}`) || 'produto'; let slug = base, n = 2;
      while (slug.length < 2 || db.prepare('SELECT 1 FROM catalogo WHERE slug = ?').get(slug)) slug = `${base}-${n++}`;
      db.prepare(`INSERT INTO catalogo (slug, ${CAMPOS.join(', ')}, ordem, atualizado) VALUES (?, ${CAMPOS.map(() => '?').join(', ')}, ?, ?)`).run(slug, ...CAMPOS.map((k) => p[k]), 500, relogio()); recarregar(); return doPainelUm(slug);
    },
    editar(slug, corpo, quem = '') {
      const atual = existir(slug); conferirVersao(atual, corpo.versao); const p = validar(corpo, atual); if (atual.regra && situacao(atual.regra) !== 'encerrado' && !p.receita) conferirPreco(atual.regra, atual, p.preco);
      banco.transacao(() => { guardarAntes(atual, quem); db.prepare(`UPDATE catalogo SET ${CAMPOS.map((k) => `${k} = ?`).join(', ')}, atualizado = ?, versao = versao + 1 WHERE slug = ?`).run(...CAMPOS.map((k) => p[k]), relogio(), slug); if (p.receita) db.prepare('DELETE FROM desconto_produtos WHERE slug = ?').run(slug); }); recarregar(); return doPainelUm(slug);
    },
    disponibilizar(slug, tem) { existir(slug); db.prepare('UPDATE catalogo SET disponivel = ?, atualizado = ?, versao = versao + 1 WHERE slug = ?').run(tem ? 1 : 0, relogio(), slug); recarregar(); return doPainelUm(slug); },
    // As últimas dez versões de cada produto: quem mudou, quando e como estava antes
    versoes(slug) { existir(slug); return db.prepare('SELECT versao, dados, quem, em FROM catalogo_versoes WHERE slug = ? ORDER BY versao DESC').all(slug).map(({ dados, ...v }) => ({ ...v, dados: { ...JSON.parse(dados), receita: Boolean(JSON.parse(dados).receita), disponivel: Boolean(JSON.parse(dados).disponivel), publicado: Boolean(JSON.parse(dados).publicado) } })); },
    excluir(slug) { const p = existir(slug); db.prepare('UPDATE catalogo SET apagado = 1 WHERE slug = ?').run(slug); recarregar(); return p; },
    restaurar(slug) { if (typeof slug !== 'string' || !db.prepare('UPDATE catalogo SET apagado = 0 WHERE slug = ? AND apagado = 1').run(slug).changes) throw new ErroDeDados('', 'Produto não encontrado.'); recarregar(); return doPainelUm(slug); },

    descontos: () => descontos.map((d) => ({ ...d, produtos: d.produtos.filter((s) => mapa.has(s)), situacao: situacao(d), nome: rotulo(d) })),
    salvarDesconto(id, c) {
      const agora = relogio(), antigo = id ? descontos.find((d) => d.id === id) ?? (() => { throw new ErroDeDados('', 'Desconto não encontrado.'); })() : null, d = { tipo: c.tipo, leve: null, pague: null, minimo: null, porcento: null, valor: null, inicio: c.inicio ?? null, fim: c.fim ?? null };
      if (!['leve', 'pacote', 'porcento', 'preco'].includes(d.tipo)) throw new ErroDeDados('tipo', 'Escolha o tipo de desconto.');
      if (d.tipo === 'leve' || d.tipo === 'pacote') d.leve = inteiro(c.leve, 'leve', 2, 12, 'Leve de 2 a 12 unidades.');
      if (d.tipo === 'leve') d.pague = inteiro(c.pague, 'pague', 1, d.leve - 1, 'O cliente precisa pagar menos unidades do que leva.');
      if (d.tipo === 'porcento') { d.porcento = inteiro(c.porcento, 'porcento', 1, 90, 'Use de 1% a 90%.'); d.minimo = inteiro(c.minimo ?? 1, 'minimo', 1, 20, 'Use de 1 a 20 unidades.'); }
      if (d.tipo === 'pacote' || d.tipo === 'preco') { d.valor = centavos(c.valor, 'valor'); if (!d.valor) throw new ErroDeDados('valor', 'Coloque o preço com desconto.'); }
      for (const k of ['inicio', 'fim']) if (d[k] !== null && (!Number.isInteger(d[k]) || d[k] < agora - 366 * 86_400_000 || d[k] > agora + 732 * 86_400_000)) throw new ErroDeDados(k, 'Confira a data.');
      if (d.fim !== null && (d.fim <= agora || d.fim <= (d.inicio ?? 0))) throw new ErroDeDados('fim', 'A data de fim precisa ser depois de hoje e do início.');
      const slugs = [...new Set(Array.isArray(c.produtos) ? c.produtos : [])]; if (!slugs.length) throw new ErroDeDados('produtos', 'Escolha pelo menos um produto.'); if (slugs.length > 200) throw new ErroDeDados('produtos', 'Escolha até 200 produtos.');
      if (d.tipo === 'preco' && slugs.length > 1) throw new ErroDeDados('produtos', 'Preço fechado vale para um produto por vez. Para vários, use porcentagem.');
      for (const s of slugs) { const p = existir(s); if (p.receita) throw new ErroDeDados('produtos', `"${p.nome}" precisa de receita e não pode ter promoção no site.`); if (p.regra && p.regra.id !== id && situacao(p.regra) !== 'encerrado') throw new ErroDeDados('produtos', `"${p.nome}" já está no desconto "${rotulo(p.regra)}".`); conferirPreco(d, p); }
      const nomes = Object.keys(d); let novo = id;
      banco.transacao(() => { if (antigo) db.prepare(`UPDATE descontos SET ${nomes.map((k) => `${k} = ?`).join(', ')}, ativo = 1 WHERE id = ?`).run(...Object.values(d), id); else novo = Number(db.prepare(`INSERT INTO descontos (${nomes.join(', ')}, criado) VALUES (${nomes.map(() => '?').join(', ')}, ?)`).run(...Object.values(d), agora).lastInsertRowid);
        db.prepare('DELETE FROM desconto_produtos WHERE desconto = ?').run(novo); const por = db.prepare('INSERT OR REPLACE INTO desconto_produtos (slug, desconto) VALUES (?, ?)'); slugs.forEach((s) => por.run(s, novo)); });
      recarregar(); return this.descontos().find((x) => x.id === novo);
    },
    ligarDesconto(id, ativo) { if (!db.prepare('UPDATE descontos SET ativo = ? WHERE id = ?').run(ativo ? 1 : 0, id).changes) throw new ErroDeDados('', 'Desconto não encontrado.'); recarregar(); return this.descontos().find((x) => x.id === id); },
    excluirDesconto(id) { const d = descontos.find((x) => x.id === id); if (!d) throw new ErroDeDados('', 'Desconto não encontrado.'); db.prepare('DELETE FROM descontos WHERE id = ?').run(id); recarregar(); return d; },
    recarregar, // outra máquina mudou o banco
    // Muda quando algum desconto começa ou termina sozinho pela data
    marca: () => descontos.map((d) => d.id + situacao(d)).join()
  };
  // Tamanho gravado na própria foto: a página reserva o espaço certo antes de ela chegar.
  function medidasDe(foto) {
    if (!medidas.has(foto)) { let m; const id = /^\/foto\/(.+)$/.exec(foto)?.[1]; try { m = id ? db.prepare('SELECT l, a FROM fotos WHERE id = ?').get(id) : medir(readFileSync(new URL(`../public${foto}`, import.meta.url))); } catch { /* arquivo ausente */ } medidas.set(foto, m ? [m.l, m.a] : [320, 320]); }
    return medidas.get(foto);
  }
}
