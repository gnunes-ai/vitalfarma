import { createHash, randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';
import { ErroDeDados } from './regras.mjs';

// scrypt com 64 MB por tentativa: adivinhar senha fica caro mesmo com o banco em mãos
const CUSTO = { N: 65536, r: 8, p: 2, maxmem: 200 * 1024 * 1024 };
const HORAS = 12;
const chaveDe = (c) => createHash('sha256').update(c).digest('hex');
const formato = (sal, h) => `scrypt$${CUSTO.N}$${CUSTO.r}$${CUSTO.p}$${sal.toString('base64url')}$${h.toString('base64url')}`;
const resumir = (senha, sal, custo = CUSTO) => new Promise((ok, erro) => scrypt(senha.normalize('NFKC'), sal, 32, custo, (e, h) => (e ? erro(e) : ok(h))));
const criarResumo = async (senha) => { const sal = randomBytes(16); return formato(sal, await resumir(senha, sal)); };
const criarResumoJa = (senha) => { const sal = randomBytes(16); return formato(sal, scryptSync(senha.normalize('NFKC'), sal, 32, CUSTO)); };
// Hospedagem de terceiros recebe só o resumo da senha, nunca a senha: "resumo." + o texto acima em base64url, sempre com o mesmo custo
const DE_FORA = new RegExp(`^scrypt\\$${CUSTO.N}\\$${CUSTO.r}\\$${CUSTO.p}\\$[\\w-]{22}\\$[\\w-]{43}$`);
export const resumoParaFora = (senha) => `resumo.${Buffer.from(criarResumoJa(senha)).toString('base64url')}`;
function resumoInicial(senha) {
  if (!senha.startsWith('resumo.')) return criarResumoJa(senha);
  const r = Buffer.from(senha.slice(7), 'base64url').toString(); if (!DE_FORA.test(r)) throw new Error('O resumo de uma das senhas iniciais está incompleto. Gere de novo com scripts/resumos.mjs.');
  return r;
}
async function confere(senha, guardado) {
  const [, N, r, p, sal, h] = guardado.split('$');
  const custo = { N: Number(N), r: Number(r), p: Number(p), maxmem: CUSTO.maxmem };
  return timingSafeEqual(await resumir(senha, Buffer.from(sal, 'base64url'), custo), Buffer.from(h, 'base64url'));
}

export const normalizarUsuario = (v) => (typeof v === 'string' ? v.normalize('NFKC').trim().toLowerCase() : '');
function validarUsuario(v) {
  const u = normalizarUsuario(v);
  if (!/^[a-z0-9._+-]{3,40}(@[a-z0-9.-]{3,60})?$/.test(u)) throw new ErroDeDados('usuario', 'Use um e-mail ou um nome de usuário com 3 letras ou mais, sem espaços.');
  return u;
}
function validarNome(v) {
  const n = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
  if (n.length < 2 || n.length > 60) throw new ErroDeDados('nome', 'Escreva o nome da pessoa.');
  return n;
}
const FRACAS = /^(?:(.)\1+|0?1234567890?\d*|qwerty.*|senha\d*|password\d*|vitalfarma\d*|farmacia\d*)$/i;
export function validarSenha(v, usuario = '') {
  if (typeof v !== 'string' || v.length < 10) throw new ErroDeDados('senha', 'A senha precisa de pelo menos 10 caracteres.');
  if (v.length > 200) throw new ErroDeDados('senha', 'Use uma senha de até 200 caracteres.');
  if (FRACAS.test(v) || (usuario && v.toLowerCase().includes(usuario.split('@')[0]))) throw new ErroDeDados('senha', 'Essa senha é fácil de adivinhar. Misture palavras que só você conhece.');
  return v;
}
const validarPapel = (v) => { if (!['dono', 'equipe', 'entrega'].includes(v)) throw new ErroDeDados('papel', 'Escolha funcionário, entregador ou dono.'); return v; };

// Com CRF preenchido, a conta pode conferir receitas. Quem preenche é o dono.
function validarCrf(v) { const c = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''; if (c && !/^[A-Za-zÀ-ú]{2}[A-Za-zÀ-ú0-9 ./()-]{2,28}$/.test(c)) throw new ErroDeDados('crf', 'Escreva o CRF com o estado e o número. Exemplo: RS 12345.'); return c; }

export function abrirContas(banco, iniciais = [], relogio = Date.now) {
  const { db } = banco;
  // As contas do .env existem só até alguém trocar a senha pelo painel. A da equipe é criada uma única vez:
  // se o dono a excluir, ela não pode voltar sozinha com a senha antiga quando o servidor reiniciar.
  const jaCriada = (c) => (c.papel === 'entrega' ? 'entregador-criado' : c.crf ? 'farmaceutico-criado' : 'equipe-criada');
  for (const c of iniciais) {
    const ja = db.prepare('SELECT id, inicial, digital FROM contas WHERE usuario = ?').get(c.usuario), digital = chaveDe(`inicial:${c.senha}`);
    if (!ja && (c.papel === 'dono' ? !db.prepare("SELECT 1 FROM contas WHERE papel = 'dono'").get() : banco.ajuste(jaCriada(c), '') !== 'sim')) {
      if (c.papel !== 'dono') banco.ajustar(jaCriada(c), 'sim');
      db.prepare('INSERT INTO contas (nome, usuario, senha, papel, inicial, digital, criada, crf) VALUES (?, ?, ?, ?, 1, ?, ?, ?)').run(c.nome, c.usuario, resumoInicial(c.senha), c.papel, digital, relogio(), c.crf ?? '');
    } else if (ja?.inicial === 1 && ja.digital !== digital) db.prepare('UPDATE contas SET senha = ?, digital = ? WHERE id = ?').run(resumoInicial(c.senha), digital, ja.id);
  }
  // Quem deu a habilitação, e quando: fica na conta e no registro
  for (const [c, tipo] of [['crf_por', "TEXT NOT NULL DEFAULT ''"], ['crf_em', 'INTEGER']]) if (!db.prepare('PRAGMA table_info(contas)').all().some((x) => x.name === c)) db.exec(`ALTER TABLE contas ADD COLUMN ${c} ${tipo}`);
  const conferido = (registro, antes, certo) => { if (registro && registro !== antes && certo !== true) throw new ErroDeDados('crfConferido', 'Confirme que você conferiu esse CRF no conselho antes de liberar.'); };
  const semCrf = (papel, registro) => { if (papel === 'entrega' && registro) throw new ErroDeDados('crf', 'Conta de entregador não confere receita. Deixe o CRF em branco.'); };
  const DUBLE = criarResumo(randomBytes(12).toString('hex')); // usuário inexistente gasta o mesmo tempo
  const publica = (c) => c && { id: c.id, nome: c.nome, usuario: c.usuario, papel: c.papel, crf: c.crf, crfPor: c.crf_por ?? '', crfEm: c.crf_em ?? null, ativa: Boolean(c.ativa), inicial: Boolean(c.inicial), provisoria: c.inicial === 2, ultimo: c.ultimo };
  const achar = (id) => db.prepare('SELECT * FROM contas WHERE id = ?').get(id) ?? (() => { throw new ErroDeDados('', 'Conta não encontrada.'); })();
  const derrubar = (id, menos = '') => db.prepare('DELETE FROM sessoes WHERE conta = ? AND chave <> ?').run(id, menos);
  const sobraDono = (id) => { if (!db.prepare("SELECT 1 FROM contas WHERE papel = 'dono' AND ativa = 1 AND id <> ?").get(id)) throw new ErroDeDados('', 'O painel precisa de pelo menos um dono ativo.'); };

  return {
    horas: HORAS,
    iniciais: () => iniciais.filter((c) => db.prepare('SELECT 1 FROM contas WHERE usuario = ? AND inicial = 1 AND ativa = 1').get(c.usuario)),
    async entrar(usuario, senha) {
      const c = db.prepare('SELECT * FROM contas WHERE usuario = ? AND ativa = 1').get(normalizarUsuario(usuario));
      const certo = await confere(typeof senha === 'string' ? senha.slice(0, 200) : '', c?.senha ?? await DUBLE);
      if (!c || !certo) return null;
      const chave = randomBytes(32).toString('base64url'), agora = relogio();
      db.prepare('DELETE FROM sessoes WHERE fim < ?').run(agora);
      db.prepare('INSERT INTO sessoes VALUES (?, ?, ?)').run(chaveDe(chave), c.id, agora + HORAS * 3_600_000);
      db.prepare('UPDATE contas SET ultimo = ? WHERE id = ?').run(agora, c.id);
      return { chave, conta: publica(c) };
    },
    sessao(cookie) {
      const chave = chaveDe(cookie);
      const c = db.prepare('SELECT c.* FROM sessoes s JOIN contas c ON c.id = s.conta WHERE s.chave = ? AND s.fim > ? AND c.ativa = 1').get(chave, relogio());
      return c ? { chave, conta: publica(c) } : null;
    },
    sair: (chave) => db.prepare('DELETE FROM sessoes WHERE chave = ?').run(chave),
    lista: () => db.prepare("SELECT * FROM contas ORDER BY papel, nome COLLATE NOCASE").all().map(publica),
    async criar({ nome, usuario, senha, papel, crf, crfConferido }, quem = '') {
      const registro = validarCrf(crf); conferido(registro, '', crfConferido);
      const u = validarUsuario(usuario), n = validarNome(nome), p = validarPapel(papel); semCrf(p, registro); validarSenha(senha, u);
      const h = await criarResumo(senha);
      if (db.prepare('SELECT 1 FROM contas WHERE usuario = ?').get(u)) throw new ErroDeDados('usuario', 'Já existe uma conta com esse usuário.');
      return publica(achar(db.prepare('INSERT INTO contas (nome, usuario, senha, papel, criada, crf, crf_por, crf_em, inicial) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 2)').run(n, u, h, p, relogio(), registro, registro ? quem : '', registro ? relogio() : null).lastInsertRowid));
    },
    async mudar(id, { nome, papel, ativa, senha, crf, crfConferido }, eu, quem = '') {
      const c = achar(id), n = nome === undefined ? c.nome : validarNome(nome), p = papel === undefined ? c.papel : validarPapel(papel), a = ativa === undefined ? c.ativa : ativa === true ? 1 : 0;
      if (id === eu && (p !== c.papel || !a)) throw new ErroDeDados('', 'Você não pode tirar o próprio acesso. Peça a outro dono.');
      if (id === eu && senha) throw new ErroDeDados('senha', 'Para trocar a sua senha, use “Trocar senha”: ela pede a atual.');
      if (c.papel === 'dono' && c.ativa && (p !== 'dono' || !a)) sobraDono(id);
      const registro = crf === undefined ? (p === 'entrega' ? '' : c.crf) : validarCrf(crf); semCrf(p, registro); conferido(registro, c.crf, crfConferido); const h = senha ? await criarResumo(validarSenha(senha, c.usuario)) : null;
      db.prepare('UPDATE contas SET nome = ?, papel = ?, ativa = ?, crf = ? WHERE id = ?').run(n, p, a, registro, id);
      if (registro !== c.crf) db.prepare('UPDATE contas SET crf_por = ?, crf_em = ? WHERE id = ?').run(registro ? quem : '', registro ? relogio() : null, id);
      if (h) db.prepare("UPDATE contas SET senha = ?, inicial = 2, digital = '' WHERE id = ?").run(h, id); // provisória: a pessoa troca ao entrar
      if (id !== eu && (h || !a)) derrubar(id); // quem perdeu o acesso sai na hora
      return publica(achar(id));
    },
    async trocarMinha(sessao, atual, nova) {
      const c = achar(sessao.conta.id);
      if (!await confere(typeof atual === 'string' ? atual.slice(0, 200) : '', c.senha)) throw new ErroDeDados('atual', 'A senha atual não confere.');
      const h = await criarResumo(validarSenha(nova, c.usuario));
      db.prepare("UPDATE contas SET senha = ?, inicial = 0, digital = '' WHERE id = ?").run(h, c.id); derrubar(c.id, sessao.chave);
    },
    excluir(id, eu) { const c = achar(id); if (id === eu) throw new ErroDeDados('', 'Você não pode excluir a própria conta.'); if (c.papel === 'dono' && c.ativa) sobraDono(id); db.prepare('DELETE FROM contas WHERE id = ?').run(id); return publica(c); }
  };
}
