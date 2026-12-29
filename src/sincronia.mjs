// Várias máquinas, um banco só. Cada uma trabalha em uma cópia na memória, e nada vale antes de entrar na fila comum:
//   1. busca o que as outras gravaram; 2. faz o trabalho; 3. grava a mudança com o número seguinte.
// Se outra máquina pegou aquele número primeiro, desfaz e repete tudo já com o dado novo. Ninguém sobrescreve ninguém.
import { DatabaseSync, constants } from 'node:sqlite';
import { gunzipSync, gzipSync } from 'node:zlib';

const guardarComo = (b) => gzipSync(b).toString('base64'), ler = (t) => gunzipSync(Buffer.from(t, 'base64'));
const nome = (n) => `"${n.replaceAll('"', '""')}"`;
export class SemBanco extends Error {}

export function criarSincronia({ banco, guarda, aoMudar = () => {}, aoAvisar = () => {}, limite = 150 }) {
  const { db } = banco; let versao = 0, base = 0, baseEm = 0, visto = 0, avisos = null, fila = Promise.resolve();
  const naFila = (fn) => { const r = fila.then(fn); fila = r.catch(() => {}); return r; };
  const pedir = async (fn) => { try { return await fn(); } catch (e) { throw new SemBanco(e.message); } };
  const semChaves = (fn) => { db.exec('PRAGMA foreign_keys = OFF'); try { return fn(); } finally { db.exec('PRAGMA foreign_keys = ON'); } };
  const colunas = (d, t) => d.prepare(`PRAGMA table_info(${nome(t)})`).all().map((c) => c.name);

  // Troca o conteúdo da memória pelo da base, tabela por tabela. As colunas que só a versão nova do sistema tem ficam no padrão.
  function carregar({ versao: v, dados, em }) {
    const outro = new DatabaseSync(':memory:'); outro.deserialize(ler(dados));
    const tabelas = (d) => d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((t) => t.name), la = new Set(tabelas(outro));
    semChaves(() => banco.transacao(() => {
      for (const t of tabelas(db)) {
        db.exec(`DELETE FROM ${nome(t)}`); if (!la.has(t)) continue;
        const la2 = new Set(colunas(outro, t)), cs = colunas(db, t).filter((c) => la2.has(c)), por = db.prepare(`INSERT INTO ${nome(t)} (${cs.map(nome).join(', ')}) VALUES (${cs.map(() => '?').join(', ')})`);
        for (const l of outro.prepare(`SELECT ${cs.map(nome).join(', ')} FROM ${nome(t)} ORDER BY rowid`).iterate()) por.run(...cs.map((c) => l[c]));
      }
    }));
    outro.close(); versao = base = v; baseEm = em;
  }
  const recomecar = async () => { const b = await pedir(() => guarda.base()); if (!b) throw new SemBanco('base ausente'); carregar(b); };

  async function puxar() {
    const novos = [];
    for (let volta = 0; ; volta++) {
      if (volta > 5) throw new SemBanco('não consegui acompanhar o banco');
      const r = await pedir(() => guarda.depois(versao)); if (r.base === null) throw new SemBanco('base ausente'); base = r.base; baseEm = r.em;
      if (!r.mudancas.length && versao >= base) break; // em dia
      if (r.mudancas[0]?.versao !== versao + 1) { await recomecar(); novos.push(null); continue; } // ficou para trás do que ainda está guardado
      const deu = semChaves(() => r.mudancas.every((m) => { if (m.versao !== versao + 1 || !db.applyChangeset(ler(m.dados), { onConflict: () => constants.SQLITE_CHANGESET_ABORT })) return false; versao = m.versao; novos.push(...JSON.parse(m.avisos)); return true; }));
      if (!deu) { await recomecar(); novos.push(null); }
    }
    visto = Date.now(); if (novos.length) { aoMudar(); for (const a of novos) if (a) aoAvisar(...a); }
  }

  const compactar = async () => { if (versao > base && await pedir(() => guarda.compactar(versao, guardarComo(db.serialize())))) { base = versao; baseEm = Date.now(); } };

  return {
    versao: () => versao,
    // Dentro de uma visita, o aviso espera a gravação. Fora dela, quem chamou entrega na hora
    guardarAviso: (canal, dado) => (avisos ? Boolean(avisos.push([canal, dado])) : false),
    // Na primeira vez de todas, o que esta máquina preparou vira a base. Depois, a base é a que já existe
    abrir: () => naFila(async () => { await pedir(() => guarda.preparar()); if (!await pedir(() => guarda.base())) await pedir(() => guarda.criarBase(guardarComo(db.serialize()))); await recomecar(); aoMudar(); await puxar(); }),
    acompanhar: () => naFila(puxar),
    compactar: () => naFila(async () => { await puxar(); await compactar(); }),
    velha: (ms) => versao > base && Date.now() - baseEm > ms,
    // `idade` aceita dado de até tantos milissegundos atrás: serve para páginas, nunca para o painel
    operar: (fn, idade = 0) => naFila(async () => {
      for (let tentativa = 0; tentativa < 12; tentativa++) {
        if (tentativa || !visto || Date.now() - visto >= idade) await puxar();
        avisos = []; db.exec('SAVEPOINT visita'); const sessao = db.createSession(); let r, meus, valeu = false;
        try {
          r = await fn(); const mudou = sessao.changeset(); meus = avisos;
          if (!mudou.length) { valeu = true; } else valeu = await pedir(() => guarda.gravar(versao, guardarComo(mudou), JSON.stringify(meus)));
          if (valeu && mudou.length) { versao++; visto = Date.now(); }
        } finally { avisos = null; sessao.close(); db.exec(valeu ? 'RELEASE visita' : 'ROLLBACK TO visita; RELEASE visita'); if (!valeu) aoMudar(); }
        if (valeu) { for (const a of meus) aoAvisar(...a); if (versao - base >= limite) await compactar().catch(() => {}); return r; }
        await new Promise((ok) => setTimeout(ok, Math.random() * 40 * (tentativa + 1)));
      }
      throw new SemBanco('muitas gravações ao mesmo tempo');
    })
  };
}
