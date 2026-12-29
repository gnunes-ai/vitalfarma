// Contas do histórico, sem tela: o resumo do dono e a lista usam as mesmas regras, então o botão nunca promete outra quantidade.
export const simples = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const SITUACOES = [['todos', 'Todos'], ['entregue', 'Concluídos'], ['cancelado', 'Cancelados']];
export const filtrar = (pedidos, { q = '', so = 'todos' } = {}) => pedidos.filter((p) => (so === 'todos' || p.status === so) && (!q || simples(`${p.codigo} ${p.nome} ${p.telefone ?? ''} ${p.itens.join(' ')}`).includes(simples(q))));
export const contar = (lista) => { const ok = lista.filter((p) => p.status === 'entregue'); return { concluidos: ok.length, cancelados: lista.length - ok.length, vendido: ok.reduce((s, p) => s + (p.total ?? 0), 0) }; };
// O atalho do resumo: rótulo e filtro nascem juntos. Sem nada encerrado, não há atalho.
export function atalhoDeVendas(concluidos, cancelados) {
  if (concluidos) return { so: 'entregue', texto: concluidos === 1 ? 'Ver a venda concluída' : `Ver as ${concluidos} vendas concluídas` };
  return cancelados ? { so: 'todos', texto: 'Ver histórico do período' } : null;
}
