// Pedidos e descontos fictícios da demonstração. Quem chama abre o banco com um relógio que `marcar` consegue atrasar.
import { validarPedido } from './regras.mjs';

export function encherDeExemplos(banco, catalogo, marcar) {
  const real = Date.now(); // o relógio volta no tempo para criar cada pedido
  if (!catalogo.descontos().length) for (const d of [{ tipo: 'leve', leve: 3, pague: 2, produtos: ['sabonete-dove-original-90', 'fio-dental-oral-b-50m'] }, { tipo: 'porcento', porcento: 15, minimo: 1, produtos: ['cetaphil-locao-473', 'neutrogena-hydro-boost-gel'] }, { tipo: 'pacote', leve: 2, valor: 3990, produtos: ['pantene-hidratacao-400'] }, { tipo: 'porcento', porcento: 20, minimo: 3, produtos: ['colgate-total-12-whitening'] }]) { try { catalogo.salvarDesconto(null, d); } catch (e) { console.log(`Desconto de exemplo pulado: ${e.message}`); } }
  const entregador = banco.db.prepare("SELECT id, nome FROM contas WHERE usuario = 'entregador' AND papel = 'entrega' AND ativa = 1").get(); // as entregas de exemplo ficam com a conta fictícia
  const comReceita = catalogo.todos().find((p) => p.receita).slug;
  const ha = (min) => marcar(real - min * 60_000);
  let n = 0;
  function criar(min, nome, itens, { tipo = 'entrega', rua = 'Rua de Exemplo', numero = '100', bairro = 'Vila Nova', pagamento = 'pix', troco, obs, origem = 'site' } = {}) {
    ha(min); n += 1;
    return banco.criar(validarPedido({ itens, tipo, endereco: { rua, numero, bairro }, pagamento, troco, obs, nome, telefone: `5190000${String(n).padStart(4, '0')}` }, catalogo.achar), origem);
}
  const responder = (p, min, extra = {}) => { ha(min); if (p.receita) p = banco.conferirReceita(p, 'conferida', '', { nome: 'Farmacêutico', crf: 'CRF fictício' }); p = banco.orcar(p, { itens: p.itens.map((i) => ({ preco: i.preco ?? 1290 })), taxa: 0, minutos: 45, nota: '', ...extra }); return p.status === 'aguardando' && !extra.itens ? passar(p, min, 'separando', 'cliente') : p; }; // sem taxa cadastrada, o cliente aprova o total
  const passar = (p, min, para, quem = 'balcao') => { ha(min); return quem === 'entregador' && entregador ? (para === 'caminho' ? banco.pegar(p, entregador) : banco.entregar(p, entregador)) : banco.passar(p, para, quem); };

  criar(1, 'Marina Exemplo', [{ slug: 'pampers-confort-sec-m-70', qtd: 1 }, { slug: 'hipoglos-40g', qtd: 1 }], { numero: '212' });
  criar(3, 'Paulo Exemplo', [{ slug: comReceita, qtd: 1 }], { rua: 'Avenida de Exemplo', numero: '48', pagamento: 'cartao' });
  criar(6, 'Rita Exemplo', [{ slug: 'cetaphil-locao-473', qtd: 1 }, { nome: 'Escova macia para bebê', qtd: 1 }], { tipo: 'retirada', obs: 'Passo aí depois das 18h.' });
  let p = criar(14, 'Jorge Exemplo', [{ slug: 'centrum-essentials-mulher-60', qtd: 1 }, { slug: 'redoxon-1g-10', qtd: 2 }], { numero: '77', bairro: 'Cavalhada' });
  responder(p, 11, { itens: [{ preco: p.itens[0].preco }, { falta: true }], nota: 'O Redoxon chega amanhã.' });
  p = criar(22, 'Célia Exemplo', [{ slug: 'listerine-cool-mint-500', qtd: 2 }, { slug: 'colgate-total-12-whitening', qtd: 3 }], { numero: '305', pagamento: 'dinheiro', troco: 20000 });
  responder(p, 20);
  p = criar(31, 'Bruno Exemplo', [{ slug: 'dorflex-36', qtd: 1 }], { tipo: 'retirada' });
  passar(responder(p, 29), 18, 'pronto');
  p = criar(39, 'Tânia Exemplo', [{ slug: 'pantene-hidratacao-400', qtd: 1 }, { slug: 'nivea-creme-lata-56', qtd: 1 }], { numero: '19', bairro: 'Ipanema' });
  passar(responder(p, 37), 12, 'caminho', 'entregador');
  for (const [min, dura, nome, itens] of [[118, 34, 'Lúcia Exemplo', [{ slug: 'vick-vaporub-30g', qtd: 1 }, { slug: 'strepsils-mel-limao-8', qtd: 1 }]], [160, 41, 'André Exemplo', [{ slug: 'lavitan-az-60', qtd: 1 }]], [201, 29, 'Sônia Exemplo', [{ slug: 'g-tech-pressao-la800', qtd: 1 }]]]) {
    p = responder(criar(min, nome, itens), min - 2); p = passar(p, min - 12, 'caminho', 'entregador'); passar(p, min - dura, 'entregue', 'entregador');
}
// Um mês de vendas fictícias para o resumo do dono. O sorteio é sempre o mesmo.
  let semente = 7; const sorte = () => { semente = (semente * 16807) % 2147483647; return semente / 2147483647; }, um = (l) => l[Math.floor(sorte() * l.length)];
  const livres = catalogo.todos().filter((x) => !x.receita && x.disponivel).map((x) => x.slug), NOMES = ['Ana', 'Carlos', 'Denise', 'Eduardo', 'Fátima', 'Gustavo', 'Helena', 'Igor', 'Joana', 'Luís'], meia = Math.floor((real - 10_800_000) / 86_400_000) * 86_400_000 + 10_800_000;
  for (let d = 59; d >= 0; d--) {
    const dia = new Date(meia - d * 86_400_000 + 43_200_000).getUTCDay(), vezes = d ? Math.round((dia === 0 ? 4 : dia === 6 ? 9 : 7) * (.75 + sorte() * .7)) : 7;
    for (let i = 0; i < vezes; i++) {
      const inicio = meia - d * 86_400_000 + (8 + sorte() * 12) * 3_600_000, dura = 22 + Math.round(sorte() * 34); if (inicio + dura * 60_000 > real - 60_000) continue;
      const min = (real - inicio) / 60_000, escolhidos = [...new Set([um(livres), um(livres), um(livres)])].slice(0, 1 + Math.floor(sorte() * 3)), tipo = sorte() < .72 ? 'entrega' : 'retirada';
      let x = responder(criar(min, `${um(NOMES)} Exemplo`, escolhidos.map((slug) => ({ slug, qtd: sorte() < .75 ? 1 : 3 })), { tipo, numero: String(10 + Math.floor(sorte() * 400)), pagamento: um(['pix', 'pix', 'cartao', 'dinheiro']), origem: sorte() < .8 ? 'site' : 'balcao' }), min - 3);
      if (sorte() < .04) { passar(x, min - 6, 'cancelado'); continue; }
      x = passar(x, min - dura * .55, tipo === 'entrega' ? 'caminho' : 'pronto'); passar(x, min - dura, 'entregue');
    }
}
  banco.db.prepare("UPDATE pedidos SET arquivado = 1 WHERE status IN ('entregue', 'cancelado') AND atualizado < ? AND json_extract(dados, '$.telefone') LIKE '5190000%'").run(real - 5 * 3_600_000);
  marcar(null); return n;
}
