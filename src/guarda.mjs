// Onde a fila comum fica: duas tabelas em um Postgres. `consultar(texto, valores)` devolve as linhas.
// "vf_base" é o banco inteiro em um momento. "vf_mudancas" é tudo o que veio depois, numerado sem buracos.
export function criarGuarda(consultar) {
  const repetida = (e) => e?.code === '23505';
  return {
    async preparar() {
      for (const t of ['CREATE TABLE IF NOT EXISTS vf_base (um integer PRIMARY KEY CHECK (um = 1), versao bigint NOT NULL, dados text NOT NULL, em timestamptz NOT NULL DEFAULT now())', 'CREATE TABLE IF NOT EXISTS vf_mudancas (versao bigint PRIMARY KEY, dados text NOT NULL, avisos text NOT NULL)']) {
        try { await consultar(t, []); } catch (e) { if (!repetida(e) && e?.code !== '42P07') throw e; } // duas máquinas criando juntas
      }
    },
    async base() { const [b] = await consultar('SELECT versao, dados, em FROM vf_base', []); return b ? { versao: Number(b.versao), dados: b.dados, em: new Date(b.em).getTime() } : null; },
    async criarBase(dados) { await consultar('INSERT INTO vf_base (um, versao, dados) VALUES (1, 0, $1) ON CONFLICT DO NOTHING', [dados]); },
    async depois(versao) {
      const l = await consultar('SELECT b.versao AS base, b.em, m.versao, m.dados, m.avisos FROM vf_base b LEFT JOIN (SELECT * FROM vf_mudancas WHERE versao > $1 ORDER BY versao LIMIT 300) m ON true ORDER BY m.versao', [versao]);
      return { base: l.length ? Number(l[0].base) : null, em: l.length ? new Date(l[0].em).getTime() : 0, mudancas: l.filter((x) => x.versao !== null).map((x) => ({ versao: Number(x.versao), dados: x.dados, avisos: x.avisos })) };
    },
    // Só entra se ninguém gravou depois da versão que esta máquina viu
    async gravar(vista, dados, avisos) {
      try { return (await consultar('INSERT INTO vf_mudancas (versao, dados, avisos) SELECT $1::bigint + 1, $2, $3 WHERE (SELECT versao FROM vf_base) <= $1::bigint AND NOT EXISTS (SELECT 1 FROM vf_mudancas WHERE versao > $1::bigint) RETURNING versao', [vista, dados, avisos])).length === 1; } catch (e) { if (repetida(e)) return false; throw e; }
    },
    // Junta tudo em uma base nova e apaga as mudanças antigas: dado apagado pelo dono não sobra no histórico
    async compactar(versao, dados) { return (await consultar('WITH b AS (UPDATE vf_base SET versao = $1, dados = $2, em = now() WHERE versao < $1 RETURNING 1), m AS (DELETE FROM vf_mudancas WHERE versao <= $1 AND EXISTS (SELECT 1 FROM b)) SELECT 1 FROM b', [versao, dados])).length === 1; }
  };
}
