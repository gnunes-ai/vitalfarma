// Regras do pedido. Sem acesso a banco ou rede, para poder testar isoladamente.
import { economia, rotulo, valorLinha } from '../public/js/precos.js';
import { situarBairro } from '../public/js/bairros.js';

export const STATUS = ['novo', 'aguardando', 'separando', 'caminho', 'pronto', 'entregue', 'cancelado'];
export const FINAIS = ['entregue', 'cancelado'];
export const PAGAMENTOS = ['pix', 'cartao', 'dinheiro'];

// de -> para, e quem pode fazer cada passagem
const PASSAGENS = {
  novo: { aguardando: ['balcao'], cancelado: ['balcao', 'cliente'] },
  aguardando: { separando: ['balcao', 'cliente'], novo: ['balcao'], cancelado: ['balcao', 'cliente'] },
  separando: { caminho: ['balcao', 'entregador'], pronto: ['balcao'], aguardando: ['balcao'], novo: ['balcao'], cancelado: ['balcao'] },
  caminho: { entregue: ['balcao', 'entregador'], separando: ['balcao'], cancelado: ['balcao'] },
  pronto: { entregue: ['balcao'], separando: ['balcao'], cancelado: ['balcao'] },
  entregue: { caminho: ['balcao'], pronto: ['balcao'] },
  cancelado: {}
};

export function podePassar(pedido, para, quem) {
  if (!STATUS.includes(para)) return false;
  if (!PASSAGENS[pedido.status]?.[para]?.includes(quem)) return false;
  if (para === 'caminho' && pedido.tipo !== 'entrega') return false;
  if (para === 'pronto' && pedido.tipo !== 'retirada') return false;
  return true;
}

export class ErroDeDados extends Error {
  constructor(campo, mensagem) {
    super(mensagem);
    this.campo = campo;
  }
}

export function texto(valor, campo, { min = 0, max, rotulo }) {
  if (valor === undefined || valor === null) valor = '';
  if (typeof valor !== 'string') throw new ErroDeDados(campo, `${rotulo}: formato inválido.`);
  // remove caracteres de controle e espaços repetidos
  const limpo = valor.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
  if (limpo.length < min) throw new ErroDeDados(campo, min > 1 && limpo ? `${rotulo}: escreva um pouco mais.` : `Preencha: ${rotulo.toLowerCase()}.`);
  if (limpo.length > max) throw new ErroDeDados(campo, `${rotulo}: use até ${max} caracteres.`);
  return limpo;
}

export function normalizarTelefone(valor) {
  let d = String(valor ?? '').replace(/\D/g, '');
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
  const ddd = Number(d.slice(0, 2));
  const celular = d.length === 11 && d[2] === '9';
  const fixo = d.length === 10 && /[2-5]/.test(d[2]);
  if (ddd < 11 || !(celular || fixo)) throw new ErroDeDados('telefone', 'Confira o telefone com DDD. Exemplo: (51) 99999-0000.');
  return d;
}

export function centavos(valor, campo = 'valor') {
  if (!Number.isInteger(valor) || valor < 0 || valor > 10_000_00) throw new ErroDeDados(campo, 'Confira o valor informado.');
  return valor;
}

// catalogo: função slug -> produto. O preço vem sempre daqui, nunca do que o navegador mandou.
// bairros: lista de entrega do painel (vazia = o balcão confirma). pedeReceitaEscrita: reconhece remédio com receita escrito à mão.
export function validarPedido(corpo, catalogo = () => undefined, { bairros = [], pedeReceitaEscrita = () => false, balcao = false } = {}) {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) throw new ErroDeDados('', 'Pedido inválido.');
  if (!Array.isArray(corpo.itens) || corpo.itens.length === 0) throw new ErroDeDados('itens', 'Coloque pelo menos um item no pedido.');
  if (corpo.itens.length > 30) throw new ErroDeDados('itens', 'O pedido aceita até 30 itens. Para mais, fale com o balcão.');
  const vistos = new Set();
  let pedeReceita = false;
  const itens = corpo.itens.map((i) => {
    const p = i?.slug === undefined ? null : catalogo(i.slug);
    if (p === undefined) throw new ErroDeDados('itens', 'Um dos produtos não existe mais. Atualize a sacola.');
    if (p && !p.disponivel) throw new ErroDeDados('itens', `"${p.nome}" acabou de ficar em falta. Tire da sacola para continuar.`);
    if (p && vistos.has(p.slug)) throw new ErroDeDados('itens', 'Há um produto repetido na sacola.');
    if (p) vistos.add(p.slug);
    if (p?.receita) pedeReceita = true;
    const nome = p ? `${p.nome}, ${p.detalhe}` : texto(i?.nome, 'itens', { min: 2, max: 120, rotulo: 'Item' });
    const qtd = i?.qtd ?? 1;
    if (!Number.isInteger(qtd) || qtd < 1 || qtd > 50) throw new ErroDeDados('itens', `Confira a quantidade de "${nome}".`);
    // Item escrito: receita true ou false só quando alguém (ou o reconhecimento automático) já respondeu por ele
    if (!p) { const auto = pedeReceitaEscrita(nome), dito = balcao && typeof i?.receita === 'boolean' ? i.receita : undefined; if (auto || dito) pedeReceita = true; return { nome, qtd, ...(auto ? { receita: true, auto: true } : dito === undefined ? {} : { receita: dito }) }; }
    const desconto = economia(p.preco, qtd, p.desconto);
    return { nome, qtd, slug: p.slug, preco: p.preco, ...(p.receita ? { receita: true } : {}), ...(desconto ? { desconto, oferta: rotulo(p.desconto) } : {}) };
  });
  const tipo = corpo.tipo;
  if (!['entrega', 'retirada'].includes(tipo)) throw new ErroDeDados('tipo', 'Escolha entrega ou retirada.');
  const pagamento = corpo.pagamento || null;
  if (pagamento && !PAGAMENTOS.includes(pagamento)) throw new ErroDeDados('pagamento', 'Escolha uma forma de pagamento da lista.');
  let endereco = null;
  if (tipo === 'entrega') {
    const e = corpo.endereco ?? {};
    endereco = {
      rua: texto(e.rua, 'rua', { min: 3, max: 120, rotulo: 'Rua' }),
      numero: texto(e.numero, 'numero', { min: 1, max: 12, rotulo: 'Número' }),
      bairro: texto(e.bairro, 'bairro', { min: 2, max: 60, rotulo: 'Bairro' }),
      cidade: texto(e.cidade || 'Porto Alegre', 'cidade', { min: 2, max: 60, rotulo: 'Cidade' }),
      complemento: texto(e.complemento, 'complemento', { max: 120, rotulo: 'Complemento' })
    };
  }
  // Taxa conhecida só quando o bairro está na lista do painel. null quer dizer "a confirmar".
  const area = endereco ? situarBairro(bairros, endereco.bairro) : null;
  if (area?.caso === 'fora' && !balcao) throw new ErroDeDados('bairro', area.texto);
  const taxaPrevista = area ? area.taxa : 0, estimado = itens.every((i) => i.preco) ? itens.reduce((s, i) => s + valorLinha(i), 0) : null;
  const troco = pagamento === 'dinheiro' && corpo.troco != null ? centavos(corpo.troco, 'troco') : null;
  if (troco !== null && estimado !== null && troco < estimado + (taxaPrevista ?? 0)) throw new ErroDeDados('troco', 'O valor para troco precisa ser maior que o total do pedido.');
  return {
    itens,
    tipo,
    endereco,
    pagamento,
    troco,
    nome: texto(corpo.nome, 'nome', { min: 2, max: 80, rotulo: 'Nome' }),
    telefone: normalizarTelefone(corpo.telefone),
    estimado,
    taxaPrevista,
    receita: pedeReceita || corpo.receita === true,
    obs: texto(corpo.obs, 'obs', { max: 300, rotulo: 'Observação' })
  };
}

// A conferência vale para estes itens e quantidades. Se algo mudar, a assinatura muda e é preciso conferir de novo.
export const assinatura = (pedido) => pedido.itens.map((i) => `${i.slug ?? i.nome}×${i.qtd}${!i.slug && i.receita ? 'R' : ''}`).join('|');
export const temEscrito = (pedido) => pedido.itens.some((i) => !i.slug);
// Cada item escrito à mão precisa da própria resposta. (Pedidos antigos tinham uma só, em "triagem".)
export const semResposta = (pedido, itens = pedido.itens) => itens.filter((i) => !i.slug && !i.falta && typeof i.receita !== 'boolean' && !(pedido.triagem && !pedido.itens.some((x) => typeof x.receita === 'boolean')));
// Os itens que a conferência de receita cobre. Sem marcação por item (pedido por telefone antigo), vale para todos.
export const comReceita = (pedido) => { const l = pedido.itens.filter((i) => i.receita && !i.falta); return l.length ? l : pedido.itens.filter((i) => !i.falta); };
export const receitaLiberada = (pedido) => !pedido.receita || (pedido.conferencia?.resultado === 'conferida' && pedido.conferencia.itens === assinatura(pedido));

// O balcão responde item a item: tem (com preço unitário) ou está em falta.
export function validarOrcamento(pedido, corpo) {
  const linhas = corpo?.itens;
  if (!Array.isArray(linhas) || linhas.length !== pedido.itens.length) throw new ErroDeDados('itens', 'Responda todos os itens do pedido.');
  const itens = pedido.itens.map((item, n) => {
    const { desconto, oferta, ...base } = item;
    if (linhas[n]?.falta === true) return { ...base, falta: true, preco: null };
    const preco = centavos(linhas[n]?.preco, `preco-${n}`);
    if (preco === 0) throw new ErroDeDados(`preco-${n}`, `Coloque o preço de "${item.nome}" ou marque que está em falta.`);
    // Se o balcão muda o preço, vale o preço que ele digitou, sem o desconto do site por cima
    return { ...base, falta: false, preco, ...(desconto && preco === item.preco ? { desconto, oferta } : {}) };
  });
  const duvida = semResposta(pedido, itens)[0]; if (duvida) throw new ErroDeDados('triagem', `Diga se "${duvida.nome}" é remédio com receita.`);
  if (!receitaLiberada(pedido)) throw new ErroDeDados('receita', 'O farmacêutico precisa conferir a receita antes de o pedido seguir.');
  if (itens.every((i) => i.falta)) throw new ErroDeDados('itens', 'Todos os itens estão em falta. Fale com o cliente ou cancele o pedido.');
  // Bairro fora da lista: campo vazio não é "sem taxa". Alguém precisa decidir.
  if (corpo.taxa == null && pedido.tipo === 'entrega' && pedido.taxaPrevista === null) throw new ErroDeDados('taxa', 'Diga a taxa de entrega ou marque “Sem taxa”.');
  const taxa = corpo.taxa == null ? pedido.taxaPrevista ?? 0 : centavos(corpo.taxa, 'taxa');
  if (taxa && pedido.tipo === 'retirada') throw new ErroDeDados('taxa', 'Retirada na loja não tem taxa de entrega.');
  const minutos = corpo.minutos;
  if (!Number.isInteger(minutos) || minutos < 5 || minutos > 720) throw new ErroDeDados('minutos', 'Informe a previsão em minutos, de 5 a 720.');
  // Nada mudou em relação ao que o cliente viu ao pedir: não precisa aprovar de novo.
  // O total também é comparado com o do envio, porque o preço do item pode já ter sido mudado pelo balcão.
  const total = itens.reduce((s, i) => s + (i.falta ? 0 : valorLinha(i)), taxa);
  const igual = pedido.estimado != null && total === pedido.estimado + (pedido.taxaPrevista ?? 0) && pedido.taxaPrevista !== null && taxa === (pedido.taxaPrevista ?? 0) && itens.every((i, n) => !i.falta && i.preco === pedido.itens[n].preco);
  return {
    itens,
    taxa,
    minutos,
    igual,
    total,
    nota: texto(corpo.nota, 'nota', { max: 300, rotulo: 'Recado' })
  };
}

