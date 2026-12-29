import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomInt } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { assinatura, comReceita, podePassar, receitaLiberada, temEscrito, validarOrcamento, FINAIS } from './regras.mjs';

export class Conflito extends Error {}

export function abrirBanco(caminho, relogio = Date.now) {
  if (caminho !== ':memory:') mkdirSync(dirname(caminho), { recursive: true });
  const db = new DatabaseSync(caminho);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 3000;
    PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS pedidos (
      id INTEGER PRIMARY KEY,
      codigo TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      token_entrega TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL,
      tipo TEXT NOT NULL,
      origem TEXT NOT NULL,
      dados TEXT NOT NULL,
      total INTEGER,
      minutos INTEGER,
      previsao INTEGER,
      nota TEXT NOT NULL DEFAULT '',
      criado INTEGER NOT NULL,
      atualizado INTEGER NOT NULL,
      versao INTEGER NOT NULL DEFAULT 1,
      anonimo INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS pedidos_status ON pedidos (status, atualizado);
    CREATE TABLE IF NOT EXISTS eventos (
      id INTEGER PRIMARY KEY,
      pedido INTEGER NOT NULL REFERENCES pedidos (id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      quem TEXT NOT NULL,
      em INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS eventos_pedido ON eventos (pedido, id);
    CREATE TABLE IF NOT EXISTS produtos (slug TEXT PRIMARY KEY, preco INTEGER, disponivel INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS ajustes (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS contas (
      id INTEGER PRIMARY KEY, nome TEXT NOT NULL, usuario TEXT NOT NULL UNIQUE, senha TEXT NOT NULL, papel TEXT NOT NULL CHECK (papel IN ('dono', 'equipe', 'entrega')),
      ativa INTEGER NOT NULL DEFAULT 1, inicial INTEGER NOT NULL DEFAULT 0, digital TEXT NOT NULL DEFAULT '', criada INTEGER NOT NULL, ultimo INTEGER
    );
    CREATE TABLE IF NOT EXISTS sessoes (chave TEXT PRIMARY KEY, conta INTEGER NOT NULL REFERENCES contas (id) ON DELETE CASCADE, fim INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS catalogo (
      slug TEXT PRIMARY KEY, nome TEXT NOT NULL, marca TEXT NOT NULL, detalhe TEXT NOT NULL, corredor TEXT NOT NULL, preco INTEGER NOT NULL CHECK (preco > 0),
      ativo TEXT NOT NULL, termos TEXT NOT NULL, receita INTEGER NOT NULL, disponivel INTEGER NOT NULL, foto TEXT, vitrine REAL, curto TEXT NOT NULL,
      ordem INTEGER NOT NULL, apagado INTEGER NOT NULL DEFAULT 0, atualizado INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS fotos (id TEXT PRIMARY KEY, tipo TEXT NOT NULL, l INTEGER NOT NULL, a INTEGER NOT NULL, dados BLOB NOT NULL, em INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS descontos (
      id INTEGER PRIMARY KEY, tipo TEXT NOT NULL, leve INTEGER, pague INTEGER, minimo INTEGER, porcento INTEGER, valor INTEGER,
      inicio INTEGER, fim INTEGER, ativo INTEGER NOT NULL DEFAULT 1, criado INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS desconto_produtos (slug TEXT PRIMARY KEY REFERENCES catalogo (slug), desconto INTEGER NOT NULL REFERENCES descontos (id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS limites (chave TEXT PRIMARY KEY, n INTEGER NOT NULL, fim INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS registro (id INTEGER PRIMARY KEY, em INTEGER NOT NULL, quem TEXT NOT NULL, acao TEXT NOT NULL);
  `);

  if (!db.prepare('PRAGMA table_info(pedidos)').all().some((c) => c.name === 'arquivado')) db.exec('ALTER TABLE pedidos ADD COLUMN arquivado INTEGER NOT NULL DEFAULT 0');
  // Chave da tentativa de envio: dois toques no botão ou uma resposta perdida nunca viram dois pedidos
  if (!db.prepare('PRAGMA table_info(pedidos)').all().some((c) => c.name === 'chave')) db.exec('ALTER TABLE pedidos ADD COLUMN chave TEXT; CREATE UNIQUE INDEX pedidos_chave ON pedidos (chave) WHERE chave IS NOT NULL');
  if (!db.prepare('PRAGMA table_info(contas)').all().some((c) => c.name === 'crf')) db.exec("ALTER TABLE contas ADD COLUMN crf TEXT NOT NULL DEFAULT ''");

  // Banco criado antes da conta de entregador: a lista de permissões fica dentro da tabela, então ela é refeita com os mesmos dados
  const molde = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'contas'").get().sql;
  if (!molde.includes("'entrega'")) {
    const nova = molde.replace(/^CREATE TABLE\s+["`]?contas["`]?/i, 'CREATE TABLE contas_nova').replace("'equipe')", "'equipe', 'entrega')"); if (!nova.startsWith('CREATE TABLE contas_nova') || !nova.includes("'entrega'")) throw new Error('Não consegui atualizar a tabela de contas.');
    db.exec('PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE');
    try { db.exec(`${nova}; INSERT INTO contas_nova SELECT * FROM contas; DROP TABLE contas; ALTER TABLE contas_nova RENAME TO contas`); if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('A tabela de contas não conferiu.'); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } finally { db.exec('PRAGMA foreign_keys = ON'); }
  }

  const novoToken = () => randomBytes(18).toString('base64url');
  const LETRAS = 'ACDEFGHJKLMNPQRTUVWXY34679'; // sem caracteres que se confundem ao telefone
  const novoCodigo = () => Array.from({ length: 4 }, () => LETRAS[randomInt(LETRAS.length)]).join('');

  const montar = (l) => l && {
    id: l.id, codigo: l.codigo, token: l.token, tokenEntrega: l.token_entrega, status: l.status, tipo: l.tipo,
    origem: l.origem, ...JSON.parse(l.dados), total: l.total, minutos: l.minutos, previsao: l.previsao, nota: l.nota,
    criado: l.criado, atualizado: l.atualizado, versao: l.versao, anonimo: Boolean(l.anonimo),
    eventos: db.prepare('SELECT status, quem, em FROM eventos WHERE pedido = ? ORDER BY id').all(l.id).map((e) => ({ ...e }))
  };
  const buscar = (coluna, valor) => montar(db.prepare(`SELECT * FROM pedidos WHERE ${coluna} = ?`).get(valor));

  function transacao(fn) {
    // Na nuvem, a visita inteira já é uma transação: aqui dentro vira só um passo dela
    const [abrir, valer, desfazer] = db.isTransaction ? ['SAVEPOINT passo', 'RELEASE passo', 'ROLLBACK TO passo; RELEASE passo'] : ['BEGIN IMMEDIATE', 'COMMIT', 'ROLLBACK'];
    db.exec(abrir);
    try { const r = fn(); db.exec(valer); return r; } catch (e) { db.exec(desfazer); throw e; }
  }

  const ativos = () => new Set(db.prepare("SELECT id FROM contas WHERE papel = 'entrega' AND ativa = 1").all().map((c) => c.id));
  // Saiu pelo balcão sem dizer com quem, ou a conta de quem levava foi encerrada
  const semDono = (p, ativo) => p.status === 'caminho' && (!p.entregador || (p.entregador.id !== 0 && !ativo.has(p.entregador.id)));
  const exigirComigo = (p, conta) => { if (p.status !== 'caminho' || p.entregador?.id !== conta.id) throw new Conflito('Esta entrega não está com você.'); };

  // Só grava se ninguém mexeu no pedido desde que ele foi lido.
  function gravar(pedido, campos, quem) {
    const agora = relogio();
    const nomes = Object.keys(campos);
    const r = db.prepare(`UPDATE pedidos SET ${nomes.map((n) => `${n} = ?`).join(', ')}, atualizado = ?, versao = versao + 1 WHERE id = ? AND versao = ?`)
      .run(...Object.values(campos), agora, pedido.id, pedido.versao);
    if (r.changes !== 1) throw new Conflito('O pedido mudou em outra tela.');
    if (campos.status) db.prepare('INSERT INTO eventos (pedido, status, quem, em) VALUES (?, ?, ?, ?)').run(pedido.id, campos.status, quem, agora);
    return buscar('id', pedido.id);
  }

  return {
    db, transacao, // usados pelos módulos de contas e catálogo
    fechar: () => db.close(),
    porToken: (t) => buscar('token', t),
    porTokenEntrega: (t) => buscar('token_entrega', t),
    porId: (id) => buscar('id', id),

    porChave: (c) => buscar('chave', c),

    criar(dados, origem, pessoa = 'balcao', chave = null) {
      const { tipo, ...resto } = dados;
      const agora = relogio();
      return transacao(() => {
        const ja = chave && buscar('chave', chave); if (ja) return ja;
        let codigo;
        do codigo = novoCodigo();
        while (db.prepare("SELECT 1 FROM pedidos WHERE codigo = ? AND status NOT IN ('entregue', 'cancelado')").get(codigo));
        const r = db.prepare(`INSERT INTO pedidos (codigo, token, token_entrega, status, tipo, origem, dados, criado, atualizado, chave)
          VALUES (?, ?, ?, 'novo', ?, ?, ?, ?, ?, ?)`).run(codigo, novoToken(), novoToken(), tipo, origem, JSON.stringify(resto), agora, agora, chave);
        db.prepare("INSERT INTO eventos (pedido, status, quem, em) VALUES (?, 'novo', ?, ?)").run(r.lastInsertRowid, origem === 'site' ? 'cliente' : pessoa, agora);
        return buscar('id', r.lastInsertRowid);
      });
    },

    orcar(pedido, corpo, pessoa = 'balcao') {
      if (!podePassar(pedido, 'aguardando', 'balcao') || pedido.status !== 'novo') throw new Conflito('Este pedido não está mais esperando preço.');
      const o = validarOrcamento(pedido, corpo);
      const { itens: _antigos, ...resto } = dadosDe(pedido);
      return transacao(() => gravar(pedido, {
        dados: JSON.stringify({ ...resto, itens: o.itens, taxa: o.taxa }), total: o.total, minutos: o.minutos, nota: o.nota,
        ...(o.igual ? { status: 'separando', previsao: relogio() + o.minutos * 60_000 } : { status: 'aguardando' })
      }, pessoa));
    },

    // Só quem tem CRF chega aqui (ver app.mjs). Fica gravado quem conferiu, quando e para quais itens.
    conferirReceita(pedido, resultado, nota, { nome, crf }) {
      if (!pedido.receita || pedido.status !== 'novo') throw new Conflito('Este pedido não está esperando conferência.');
      return transacao(() => gravar(pedido, { dados: JSON.stringify({ ...dadosDe(pedido), conferencia: { resultado, nota, quem: nome, crf, em: relogio(), versao: pedido.versao, itens: assinatura(pedido), alcance: comReceita(pedido).map((i) => `${i.qtd} × ${i.nome}`) } }) }, nome));
    },
    // Item escrito à mão: alguém precisa dizer se é remédio com receita
    // alvo: a posição do item; sem ela, a resposta vale para todos os escritos. O que o sistema reconheceu sozinho não se desmarca.
    triar(pedido, receita, pessoa, alvo = null) {
      const pode = (i, n) => !i.slug && !i.auto && (alvo === null || alvo === n);
      if (!temEscrito(pedido) || pedido.status !== 'novo' || !pedido.itens.some(pode)) throw new Conflito('Este pedido não precisa desta resposta.');
      const itens = pedido.itens.map((i, n) => (pode(i, n) ? { ...i, receita } : i)), geral = pedido.receita && !pedido.triagem && !pedido.itens.some((i) => i.receita); // "geral": receita marcada para o pedido inteiro
      const novo = { ...dadosDe(pedido), itens, receita: geral || itens.some((i) => i.receita), triagem: { receita: itens.some((i) => !i.slug && i.receita), quem: pessoa, em: relogio() } };
      if (novo.conferencia && novo.conferencia.itens !== assinatura(novo)) novo.conferencia = undefined;
      return transacao(() => gravar(pedido, { dados: JSON.stringify(novo) }, pessoa));
    },
    // Receita pendente ou recusada: fica anotado que alguém já falou com o cliente
    orientar(pedido, pessoa) {
      if (pedido.status !== 'novo' || !['pendente', 'recusada'].includes(pedido.conferencia?.resultado)) throw new Conflito('Este pedido não tem receita pendente.');
      return transacao(() => gravar(pedido, { dados: JSON.stringify({ ...dadosDe(pedido), conferencia: { ...pedido.conferencia, orientado: { quem: pessoa, em: relogio() } } }) }, pessoa));
    },
    // Link enviado para a pessoa errada: o antigo deixa de funcionar na hora
    trocarLink: (pedido, qual = 'cliente') => transacao(() => gravar(pedido, { [qual === 'entregador' ? 'token_entrega' : 'token']: novoToken() }, '')),

    // quem: a permissão (cliente, balcao, entregador). pessoa: o nome que fica no histórico.
    // entregador: quem saiu com o pedido. id 0 é quem usou o link avulso, sem conta.
    passar(pedido, para, quem, pessoa = quem, entregador = quem === 'entregador' ? { id: 0, nome: '' } : undefined) {
      if (!podePassar(pedido, para, quem)) throw new Conflito('Esta etapa não está disponível agora.');
      if (para === 'separando' && !receitaLiberada(pedido) && pedido.status === 'aguardando') throw new Conflito('A receita precisa ser conferida pelo farmacêutico.');
      const campos = { status: para };
      // a previsão começa a contar quando o valor é aprovado
      if (pedido.status === 'aguardando' && para === 'separando') campos.previsao = relogio() + pedido.minutos * 60_000;
      if (pedido.status === 'separando' && para === 'caminho') campos.dados = JSON.stringify({ ...dadosDe(pedido), entregador, devolvido: undefined });
      if (pedido.status === 'caminho' && para === 'separando') campos.dados = JSON.stringify({ ...dadosDe(pedido), entregador: undefined });
      return transacao(() => gravar(pedido, campos, pessoa));
    },

    // ---- Conta de entregador ----
    entregadores: () => db.prepare("SELECT count(*) AS n FROM contas WHERE papel = 'entrega' AND ativa = 1").get().n,
    // O que está na loja para levar, o que está com esta pessoa e o que ela já entregou hoje
    entregasDe(conta, inicioDoDia) {
      const l = db.prepare("SELECT * FROM pedidos WHERE tipo = 'entrega' AND anonimo = 0 AND (status IN ('separando', 'caminho') OR (status = 'entregue' AND atualizado >= ?)) ORDER BY coalesce(previsao, criado), id").all(inicioDoDia).map(montar), ativo = ativos(), meu = (p) => p.entregador?.id === conta.id;
      return { balcao: l.filter((p) => p.status === 'separando' || semDono(p, ativo)).map((p) => paraLevar(p)), comigo: l.filter((p) => p.status === 'caminho' && meu(p)).map((p) => ({ id: p.id, ...paraEntregador(p) })), feitas: l.filter((p) => p.status === 'entregue' && meu(p)).sort((a, b) => b.atualizado - a.atualizado).map((p) => ({ codigo: p.codigo, em: p.atualizado, total: p.total, pagamento: p.pagamento })) };
    },
    pegar(pedido, conta) {
      const eu = { id: conta.id, nome: conta.nome };
      if (pedido.tipo === 'entrega' && pedido.status === 'separando') return this.passar(pedido, 'caminho', 'entregador', conta.nome, eu);
      if (pedido.status === 'caminho' && semDono(pedido, ativos())) return transacao(() => gravar(pedido, { dados: JSON.stringify({ ...dadosDe(pedido), entregador: eu }) }, conta.nome));
      throw new Conflito(pedido.status === 'caminho' ? 'Outra pessoa já saiu com este pedido.' : 'Este pedido não está mais para levar. Fale com o balcão.');
    },
    entregar(pedido, conta) { exigirComigo(pedido, conta); return this.passar(pedido, 'entregue', 'entregador', conta.nome); },
    // Ninguém atendeu, endereço errado: o pedido volta para a separação e o balcão lê o motivo
    devolver(pedido, conta, motivo) {
      exigirComigo(pedido, conta); return transacao(() => gravar(pedido, { status: 'separando', dados: JSON.stringify({ ...dadosDe(pedido), entregador: undefined, devolvido: { motivo, quem: conta.nome, em: relogio() } }) }, conta.nome));
    },

    // Abertos, mais os concluídos desde o começo do dia
    doPainel(inicioDoDia) {
      return db.prepare(`SELECT * FROM pedidos WHERE status NOT IN ('entregue', 'cancelado') OR (atualizado >= ? AND arquivado = 0) ORDER BY criado LIMIT 500`)
        .all(inicioDoDia).map(montar);
    },

    // Tira os concluídos do quadro. Continuam no histórico e nas contas.
    arquivadosDesde: (inicio) => db.prepare("SELECT count(*) AS n FROM pedidos WHERE status IN ('entregue', 'cancelado') AND arquivado = 1 AND atualizado >= ?").get(inicio).n,
    arquivar: () => db.prepare("UPDATE pedidos SET arquivado = 1 WHERE status IN ('entregue', 'cancelado') AND arquivado = 0").run().changes,
    // Pedidos encerrados num intervalo, para histórico e relatórios
    finais: (de, ate, limite = 20_000) => db.prepare(`SELECT id, codigo, status, tipo, origem, dados, total, criado, atualizado, anonimo FROM pedidos
      WHERE status IN ('entregue', 'cancelado') AND atualizado >= ? AND atualizado < ? ORDER BY atualizado DESC LIMIT ?`).all(de, ate, limite).map(({ dados, ...p }) => ({ ...p, ...JSON.parse(dados) })),
    // Exclusão definitiva: só pedidos já encerrados
    excluirFinais: (ids) => transacao(() => ids.flatMap((id) => db.prepare("DELETE FROM pedidos WHERE id = ? AND status IN ('entregue', 'cancelado') RETURNING codigo").all(id).map((p) => p.codigo))),

    // O cliente pediu para sumir: apaga os dados pessoais e os itens agora; o valor continua nas contas.
    apagarDados: (ids) => transacao(() => ids.flatMap((id) => db.prepare(`UPDATE pedidos SET ${SEM_DADOS} WHERE id = ? AND anonimo = 0 AND status IN ('entregue', 'cancelado') RETURNING codigo`).all(id).map((p) => p.codigo))),

    guardarFoto(dados, { tipo, l, a }) { const id = novoToken(); db.prepare('INSERT INTO fotos VALUES (?, ?, ?, ?, ?, ?)').run(id, tipo, l, a, dados, relogio()); return id; },
    foto: (id) => db.prepare('SELECT tipo, dados FROM fotos WHERE id = ?').get(id),
    // Fotos enviadas e nunca usadas somem depois de um dia
    limparFotos: () => db.prepare("DELETE FROM fotos WHERE em < ? AND '/foto/' || id NOT IN (SELECT foto FROM catalogo WHERE foto IS NOT NULL)").run(relogio() - 86_400_000).changes,

    registrar(quem, acao) { db.prepare('INSERT INTO registro (em, quem, acao) VALUES (?, ?, ?)').run(relogio(), quem, acao); },
    registros: () => { db.prepare('DELETE FROM registro WHERE em < ?').run(relogio() - 180 * 86_400_000); return db.prepare('SELECT em, quem, acao FROM registro ORDER BY id DESC LIMIT 80').all().map((r) => ({ ...r })); },

    // Apaga os dados pessoais e os itens; sobram etapas, horários e valores para as contas da farmácia.
    apagarAntigos(dias) {
      const limite = relogio() - dias * 86_400_000;
      return db.prepare(`UPDATE pedidos SET ${SEM_DADOS}
        WHERE anonimo = 0 AND status IN ('entregue', 'cancelado') AND atualizado < ?`).run(limite).changes;
    },

    produtosAntigos: () => new Map(db.prepare('SELECT slug, preco, disponivel FROM produtos').all().map((l) => [l.slug, { preco: l.preco, disponivel: Boolean(l.disponivel) }])),

    ajuste: (chave, padrao) => db.prepare('SELECT valor FROM ajustes WHERE chave = ?').get(chave)?.valor ?? padrao,
    ajustar: (chave, valor) => db.prepare('INSERT INTO ajustes VALUES (?, ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor').run(chave, String(valor))
  };
}

const SEM_DADOS = `dados = '{"itens":[]}', nota = '', chave = NULL, token = 'x' || id, token_entrega = 'y' || id, anonimo = 1`;
const dadosDe = ({ itens, endereco, pagamento, troco, nome, telefone, receita, obs, taxa, estimado, taxaPrevista, conferencia, triagem, entregador, devolvido }) =>
  ({ itens, endereco, pagamento, troco, nome, telefone, receita, obs, taxa, estimado, taxaPrevista, conferencia, triagem, entregador, devolvido });

// ---- O que cada pessoa pode ver ----

// Quem só tem o link vê o andamento. Itens, valores e aprovação pedem a confirmação do telefone.
export function andamento(p) {
  return { codigo: p.codigo, status: p.status, tipo: p.tipo, previsao: p.previsao, criado: p.criado, eventos: p.eventos.map(({ status, em }) => ({ status, em })), aberto: !FINAIS.includes(p.status), protegido: true };
}
export function paraCliente(p) {
  return {
    versao: p.versao, taxaPrevista: p.taxaPrevista === undefined ? 0 : p.taxaPrevista, conferencia: p.receita ? p.conferencia?.resultado ?? 'esperando' : null, recadoReceita: p.receita && p.conferencia?.resultado !== 'conferida' ? p.conferencia?.nota ?? '' : '',
    codigo: p.codigo, status: p.status, tipo: p.tipo, itens: p.itens, taxa: p.taxa ?? 0, estimado: p.estimado ?? null, total: p.total, minutos: p.minutos,
    previsao: p.previsao, nota: p.nota, receita: p.receita, pagamento: p.pagamento, primeiroNome: (p.nome ?? '').split(' ')[0],
    entregarEm: p.endereco ? `${p.endereco.rua}, ${p.endereco.numero}` : null, criado: p.criado,
    eventos: p.eventos.map(({ status, em }) => ({ status, em })), aberto: !FINAIS.includes(p.status)
  };
}

// Cópia para pedir de novo. Contato e endereço completos só voltam para o aparelho que fez o pedido.
export function paraRepetir(p, dono) {
  return {
    codigo: p.codigo, criado: p.criado, tipo: p.tipo, pagamento: p.pagamento ?? null, itens: p.itens.map(({ slug, nome, qtd, preco }) => ({ slug: slug ?? null, nome, qtd, preco: preco ?? null })),
    dados: dono ? { nome: p.nome, telefone: p.telefone, ...(p.endereco ?? {}) } : null
  };
}

const volumes = (p) => p.itens.filter((i) => !i.falta).reduce((s, i) => s + i.qtd, 0);
// Antes de pegar a sacola: o bastante para escolher a rota e separar o troco. Telefone, sobrenome e recado só depois.
const paraLevar = (p) => ({ id: p.id, codigo: p.codigo, saiu: p.status === 'caminho', nome: (p.nome ?? '').split(' ')[0], rua: p.endereco.rua, numero: p.endereco.numero, bairro: p.endereco.bairro, volumes: volumes(p), total: p.total, pagamento: p.pagamento, troco: p.troco, previsao: p.previsao, voltou: p.devolvido?.motivo ?? null });
// O entregador não recebe os nomes dos produtos. Depois da entrega, perde também o endereço e o telefone.
export function paraEntregador(p) {
  const base = { codigo: p.codigo, status: p.status, tipo: p.tipo };
  if (!['separando', 'caminho'].includes(p.status)) return base;
  return {
    ...base, nome: p.nome, telefone: p.telefone, endereco: p.endereco, obs: p.obs, volumes: volumes(p),
    total: p.total, pagamento: p.pagamento, troco: p.troco, receita: p.receita, previsao: p.previsao
  };
}
