import { DatabaseSync, backup } from 'node:sqlite';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

const NOME = /^(?:pedidos|antes-de-restaurar)-\d{4}-\d{2}-\d{2}T[\d-]+Z\.db$/;
const marca = (agora) => new Date(agora).toISOString().replace(/[:.]/g, '-');
const pasta = (banco) => join(dirname(banco), 'copias');

// Uma cópia só vale se abre, está íntegra e tem as partes principais
export function conferirCopia(arquivo) {
  if (!existsSync(arquivo)) throw new Error('Não achei esse arquivo de cópia.');
  let db;
  try {
    db = new DatabaseSync(arquivo, { readOnly: true });
    if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('danificado');
    const contar = (t) => db.prepare(`SELECT count(*) n FROM ${t}`).get().n;
    return { pedidos: contar('pedidos'), catalogo: contar('catalogo'), contas: contar('contas') };
  } catch { throw new Error('Este arquivo não é uma cópia válida ou está danificado. Nada foi alterado.'); } finally { db?.close(); }
}

async function passar(de, para) {
  const db = new DatabaseSync(de, { readOnly: true });
  try { await backup(db, para); } finally { db.close(); }
}

// As cópias também têm dados de clientes: vencem no mesmo prazo do sistema
export async function copiar(banco, dias, agora = Date.now()) {
  if (!existsSync(banco)) throw new Error('Ainda não há banco para copiar.');
  const p = pasta(banco); mkdirSync(p, { recursive: true });
  const arquivo = join(p, `pedidos-${marca(agora)}.db`); await passar(banco, arquivo);
  let conta; try { conta = conferirCopia(arquivo); } catch (e) { rmSync(arquivo, { force: true }); throw e; }
  let apagadas = 0;
  for (const f of readdirSync(p)) if (NOME.test(f) && join(p, f) !== arquivo && statSync(join(p, f)).mtimeMs < agora - dias * 86_400_000) { rmSync(join(p, f)); apagadas++; }
  return { arquivo, apagadas, ...conta };
}

export async function restaurar(copia, banco, agora = Date.now()) {
  conferirCopia(copia); const novo = `${banco}.restaurando`; mkdirSync(dirname(banco), { recursive: true }); rmSync(novo, { force: true });
  await passar(copia, novo); const conta = conferirCopia(novo); let anterior = null;
  if (existsSync(banco)) { mkdirSync(pasta(banco), { recursive: true }); anterior = join(pasta(banco), `antes-de-restaurar-${marca(agora)}.db`); await passar(banco, anterior); }
  for (const s of ['-wal', '-shm', '-journal']) rmSync(banco + s, { force: true });
  renameSync(novo, banco); return { anterior, ...conta };
}
