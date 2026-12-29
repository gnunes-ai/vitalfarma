// Duas coisas diferentes, nunca no mesmo botão: apagar os dados do cliente (as contas ficam) e excluir o registro (as contas mudam).
import { el } from './util.js';
import { avisar } from './comum.js';
import { reais } from './modelos.js';
import { chamar, perguntar, plural, tentar } from './painel-central.js';
export async function excluirPedidos(lista) {
  const feitos = lista.filter((p) => p.status === 'entregue'), vale = feitos.reduce((s, p) => s + (p.total ?? 0), 0), codigos = lista.slice(0, 8).map((p) => p.codigo).join(', ') + (lista.length > 8 ? ` e mais ${lista.length - 8}` : ''), comDados = lista.some((p) => !p.anonimo);
  const opcao = (v, titulo, texto, m) => el('label', { class: 'pergunta-opcao' }, el('input', { type: 'radio', name: 'destino', value: v, checked: m }), el('span', {}, el('strong', {}, titulo), el('small', {}, texto)));
  const motivo = el('select', { class: 'entrada', id: 'pg-motivo' }, el('option', { value: 'teste' }, 'Era um teste'), el('option', { value: 'duplicado' }, 'Pedido repetido'), el('option', { value: 'erro' }, 'Lançado por engano')), caixaMotivo = el('div', { class: 'campo', hidden: comDados }, el('label', { htmlFor: 'pg-motivo' }, 'Por que excluir'), motivo);
  const corpo = el('div', { class: 'pergunta-corpo', onchange: () => { caixaMotivo.hidden = qual() !== 'excluir'; corpo.closest('dialog').querySelector('.pergunta-pe .botao:last-child').textContent = SIM[qual()]; } }, el('p', {}, `${plural(lista.length, 'pedido', 'pedidos')}: ${codigos}.`),
    comDados ? opcao('dados', 'Apagar só os dados do cliente', 'Nome, telefone, endereço e itens somem agora. O valor continua nas suas contas.', true) : null,
    opcao('excluir', 'Excluir o registro inteiro', vale ? `Seus relatórios perdem ${reais(vale)} em ${plural(feitos.length, 'venda', 'vendas')}. Use para teste ou repetido, não para corrigir venda real.` : 'Só há cancelados aqui: suas vendas não mudam.', !comDados), caixaMotivo, el('p', { class: 'nota' }, 'As duas opções não têm volta e ficam no registro com o seu nome. Para só limpar a fila, use “Limpar esta lista” em Pedidos.'));
  const SIM = { dados: 'Apagar os dados', excluir: lista.length === 1 ? 'Excluir o pedido' : `Excluir ${lista.length} pedidos` }, qual = () => corpo.querySelector('input:checked')?.value;
  if (!await perguntar(lista.length === 1 ? 'Apagar este pedido?' : `Apagar ${lista.length} pedidos?`, corpo, SIM[qual()], 'Voltar')) return false;
  const ids = lista.map((p) => p.id), dados = qual() === 'dados';
  return Boolean(await tentar(async () => { if (dados) { const r = await chamar('/historico/apagar-dados', { ids }); avisar(`Dados apagados em ${plural(r.apagados, 'pedido', 'pedidos')}`); } else { const r = await chamar('/historico/excluir', { ids, motivo: motivo.value }); avisar(plural(r.excluidos, 'pedido excluído', 'pedidos excluídos')); } return true; }));
}
