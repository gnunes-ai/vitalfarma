// Números do painel. Contam só pedidos concluídos, pela hora em que foram entregues ou retirados.
import { valorLinha } from '../public/js/precos.js';
const DIA = 86_400_000, HORA = 3_600_000, FUSO = 3 * HORA; // Porto Alegre, UTC-3, sem horário de verão
export const inicioDoDia = (t = Date.now()) => Math.floor((t - FUSO) / DIA) * DIA + FUSO;
const mediana = (l) => { if (!l.length) return null; const o = [...l].sort((a, b) => a - b), m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };
const soma = (l, f) => l.reduce((s, x) => s + f(x), 0);

export function resumoDoDia(banco, agora) {
  const feitos = banco.finais(inicioDoDia(agora), agora + 1).filter((p) => p.status === 'entregue');
  return { concluidos: feitos.length, vendido: soma(feitos, (p) => p.total ?? 0), tempo: mediana(feitos.map((p) => (p.atualizado - p.criado) / 60_000)) };
}
export function relatorio(banco, periodo, agora) {
  const hoje = inicioDoDia(agora), dias = { hoje: 1, 7: 7, 30: 30 }[periodo], de = hoje - (dias - 1) * DIA;
  // Compara com o período anterior até esta mesma hora, senão a manhã sempre pareceria pior que ontem
  const todos = banco.finais(de - dias * DIA, agora + 1), agoraMesmo = todos.filter((p) => p.atualizado >= de), antes = todos.filter((p) => p.atualizado < de && p.atualizado < agora - dias * DIA + 1);
  const feitos = agoraMesmo.filter((p) => p.status === 'entregue'), feitosAntes = antes.filter((p) => p.status === 'entregue');
  const serie = [];
  if (dias === 1) {
    const horas = feitos.map((p) => Math.floor((p.atualizado - hoje) / HORA)), ini = Math.min(8, ...horas), fim = Math.max(Math.min(21, Math.max(18, Math.floor((agora - hoje) / HORA))), ...horas);
    for (let h = ini; h <= fim; h++) { const l = feitos.filter((_, i) => horas[i] === h); serie.push({ nome: `${h}h`, longo: `Das ${h}h às ${h + 1}h`, valor: soma(l, (p) => p.total ?? 0), pedidos: l.length }); }
  } else for (let d = 0; d < dias; d++) { const t = de + d * DIA, l = feitos.filter((p) => p.atualizado >= t && p.atualizado < t + DIA), data = new Date(t); const f = (o) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', ...o }).format(data); serie.push({ nome: dias === 7 ? f({ weekday: 'short' }).replace('.', '') : f({ day: 'numeric' }), longo: f({ weekday: 'long', day: 'numeric', month: 'long' }), valor: soma(l, (p) => p.total ?? 0), pedidos: l.length }); }
  const porProduto = new Map(); for (const p of feitos) for (const i of p.itens) if (!i.falta && i.preco) { const c = porProduto.get(i.slug ?? i.nome) ?? { nome: i.nome, qtd: 0, valor: 0 }; c.qtd += i.qtd; c.valor += valorLinha(i); porProduto.set(i.slug ?? i.nome, c); }
  const dividir = (campo) => Object.fromEntries([...Map.groupBy(feitos, (p) => p[campo] ?? 'combinar')].map(([k, l]) => [k, l.length]));
  const vendido = soma(feitos, (p) => p.total ?? 0), vendidoAntes = soma(feitosAntes, (p) => p.total ?? 0);
  return {
    periodo, vendido, vendidoAntes, pedidos: feitos.length, pedidosAntes: feitosAntes.length, ticket: feitos.length ? Math.round(vendido / feitos.length) : null,
    tempo: mediana(feitos.map((p) => (p.atualizado - p.criado) / 60_000)), cancelados: agoraMesmo.length - feitos.length,
    descontos: soma(feitos, (p) => soma(p.itens, (i) => (i.falta ? 0 : i.desconto ?? 0))),
    serie, produtos: [...porProduto.values()].sort((a, b) => b.valor - a.valor).slice(0, 6), tipos: dividir('tipo'), pagamentos: dividir('pagamento'), origens: dividir('origem')
  };
}
