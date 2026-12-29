// Planilha do histórico. Sem tela, para ser testada: a soma da coluna "Total vendido" é o mesmo número do Resumo no mesmo período.
const partes = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const data = (ms) => partes.format(ms).replace(',', ''), valor = (c) => (c / 100).toFixed(2).replace('.', ',');
const PAGO = { pix: 'Pix', cartao: 'Cartão', dinheiro: 'Dinheiro' };
export const COLUNAS = ['Código', 'Pedido em', 'Encerrado em', 'Situação', 'Tipo', 'Unidades', 'Pagamento declarado', 'Total vendido', 'Valor cancelado'];
export const linhasDaPlanilha = (pedidos) => [COLUNAS, ...pedidos.map((p) => { const ok = p.status === 'entregue'; return [p.codigo, data(p.criado), data(p.em), ok ? 'Concluído' : 'Cancelado', p.tipo === 'entrega' ? 'Entrega' : 'Retirada', p.anonimo ? '' : p.unidades, p.anonimo ? '' : PAGO[p.pagamento] ?? 'A combinar', ok ? valor(p.total ?? 0) : '0,00', ok ? '0,00' : valor(p.total ?? 0)]; })];
// Abre no Excel: ponto e vírgula e acentos certos. O apóstrofo impede que um texto vire fórmula.
const celula = (v) => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return `"${t.replaceAll('"', '""')}"`; };
export const textoDaPlanilha = (pedidos) => `\ufeff${linhasDaPlanilha(pedidos).map((l) => l.map(celula).join(';')).join('\r\n')}`;
