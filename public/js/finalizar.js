import { $, $$, el, pedir, lerReais, mostrarTelefone, PAGAMENTO } from './util.js';
import { situarBairro } from './bairros.js';
import { avisar, buscar, eSintoma, loja, recarregarLoja, aoMudarLoja, sacola, resumo, listaDeItens, meus } from './comum.js';
import { copia, dataCurta } from './repetir.js';
import { reais } from './modelos.js';
import { totalDe } from './precos.js';
import { botaoMoto } from './botao-moto.js';
const f = $('#compra'), erro = $('#erro'), CAMPOS = ['nome', 'telefone', 'rua', 'numero', 'bairro', 'cidade', 'complemento'];
let enviando = false, bairros = [], visto = null; // visto: o total que está na tela, para o servidor conferir se ainda é o mesmo
async function desenhar() {
  if (enviando) return; let r;
  try { r = await resumo(); } catch { $('#vazia').hidden = false; $('#vazia p').textContent = 'Não consegui abrir sua sacola. Confira a internet e recarregue.'; return; }
  f.hidden = !r.linhas.length; $('#vazia').hidden = Boolean(r.linhas.length); if (f.hidden) return esvaziar();
  const foco = document.activeElement?.getAttribute?.('aria-label');
  $('#itens').replaceChildren(listaDeItens(r)); if (foco) $$('#itens button').find((b) => b.getAttribute('aria-label') === foco)?.focus();
  $('#resumo-itens').replaceChildren(...r.linhas.map((l) => el('li', {}, `${l.qtd} × ${l.p?.nome ?? l.nome ?? 'Produto indisponível'}`, el('b', {}, l.p ? reais(totalDe(l.p.preco, l.qtd, l.p.desconto)) : 'Preço a confirmar'))));
  $('#poupa').hidden = !r.poupa; $('#poupa b').textContent = reais(r.poupa); visto = r.escritos ? null : r.total;
  atual = r; somar();
}
// Sacola vazia: sai tudo que veio da compra anterior (total, "Rever valores", troco e avisos). O próximo produto começa do zero.
function esvaziar() {
  const daqui = atual && (f.contains(document.activeElement) || document.activeElement === document.body); copia.apagar(); $('#copia').hidden = true; atual = visto = null;
  $('#rever').hidden = $('#poupa').hidden = $('#pendencias').hidden = true; $('#itens').replaceChildren(); $('#resumo-itens').replaceChildren(); $('#resumo-dados').replaceChildren();
  for (const x of ['#rever span', '#total', '#poupa b', '#pendencias', '#explica', '#erro', '#troco-erro']) $(x).textContent = '';
  if (v('troco')) { f.elements.troco.value = ''; abrir($('#s-pagar')); rascunho.gravar(); } for (const x of $$('[aria-invalid]', f)) x.removeAttribute('aria-invalid');
  $('#titulo-compra').textContent = 'Finalizar pedido'; document.title = document.title.replace('Pedir de novo', 'Finalizar pedido'); if (daqui) $('#vazia a').focus();
}
// Produtos, entrega e total aparecem separados. O que o balcão ainda vai confirmar nunca vira "grátis" nem entra na conta.
let atual = null;
const v = (n) => f.elements[n].value.trim();
const area = () => (v('tipo') === 'entrega' ? (v('bairro').length > 1 ? situarBairro(bairros, v('bairro')) : { caso: 'confirmar', taxa: null, texto: '' }) : { caso: 'loja', taxa: 0, texto: '' });
const totalSabido = () => { const a = area(); return atual && !atual.escritos && a.taxa !== null ? atual.total + a.taxa : null; };
function somar() {
  if (!atual) return; const a = area(), entrega = v('tipo') === 'entrega', certo = totalSabido(), rua = v('rua'), linha = (t, d) => el('div', {}, el('dt', {}, t), el('dd', {}, d));
  $('#area').textContent = entrega ? a.texto : ''; $('#area').classList.toggle('sim', a.caso === 'sim'); $('#retirar').hidden = entrega;
  $('#resumo-dados').replaceChildren(linha(atual.escritos ? 'Itens com preço' : 'Produtos', reais(atual.total)), linha(entrega ? 'Entrega' : 'Retirada', !entrega ? 'Sem taxa' : a.caso === 'fora' ? 'Fora da área' : a.taxa === null ? 'A confirmar' : a.taxa ? reais(a.taxa) : 'Sem taxa'),
    linha('Onde', entrega ? (rua && v('bairro') ? `${rua}, ${v('bairro')}` : 'Preencha o endereço') : 'Estrada Cristiano Kraemer, 71'), linha('Previsão', 'Calculada quando o balcão aceitar'), linha('Pagamento', v('pagamento') ? `${PAGAMENTO[v('pagamento')]}, ao receber` : 'A combinar'));
  $('#rotulo-total').textContent = certo === null ? 'Total até aqui' : 'Total'; $('#total').textContent = reais(certo ?? atual.total);
  // Falta preço ou taxa: o botão diz que isto ainda é uma cotação
  const semPreco = atual.linhas.filter((l) => !l.p).length, semTaxa = entrega && a.taxa === null && a.caso !== 'fora', falta = [semPreco ? `${semPreco} ${semPreco === 1 ? 'item sem preço' : 'itens sem preço'}` : null, semTaxa ? 'taxa de entrega a confirmar' : null].filter(Boolean);
  $('#pendencias').hidden = !falta.length; const p = falta.length ? `Falta definir: ${falta.join(' e ')}. Você ainda vai aprovar o total.` : ''; if ($('#pendencias').textContent !== p) $('#pendencias').textContent = p;
  if (!enviando) $('#enviar-rotulo').textContent = falta.length ? 'Enviar para cotação' : 'Enviar pedido';
  $('#rever').hidden = false; $('#rever span').textContent = `${$('#rotulo-total').textContent}: ${$('#total').textContent}`; if ($('#troco-erro').textContent) verTroco();
  $('#explica').textContent = atual.receita ? 'Há remédio com receita: o farmacêutico confere a receita antes de separar.' : falta.length ? 'O balcão responde com o que falta. O pedido só segue depois da sua aprovação.' : 'Se algo mudar, você vê o novo total e aprova antes de o pedido seguir.';
}
// O troco é conferido ao sair do campo e de novo quando o total muda
function trocoErrado() {
  if (v('pagamento') !== 'dinheiro' || !v('troco')) return null; const n = lerReais(v('troco')), minimo = totalSabido() ?? atual?.total ?? 0;
  return n === null ? 'Escreva só números. Exemplo: 100,00.' : n < minimo ? `O valor precisa cobrir pelo menos ${reais(minimo)}.` : null;
}
function verTroco() { const m = trocoErrado(); if ($('#troco-erro').textContent !== (m ?? '')) $('#troco-erro').textContent = m ?? ''; if (m) f.elements.troco.setAttribute('aria-invalid', 'true'); else f.elements.troco.removeAttribute('aria-invalid'); return m; }
f.elements.troco.addEventListener('blur', verTroco);
// Uma chave por tentativa: repetir o mesmo envio devolve o mesmo pedido, em vez de criar outro
const sortear = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replace(/\+/g, '-').replace(/\//g, '_');
function chaveDe(corpo) { const texto = JSON.stringify(corpo); try { const g = JSON.parse(sessionStorage.getItem('vf-envio')); if (g?.texto === texto) return g.chave; } catch { /* sem armazenamento */ } const chave = sortear(); try { sessionStorage.setItem('vf-envio', JSON.stringify({ texto, chave })); } catch { /* sem armazenamento */ } return chave; }
// ---- Pôr mais produtos sem sair daqui: procura no catálogo e, se não achar, deixa escrito para o balcão ----
const campoMais = el('input', { class: 'entrada', id: 'mais', type: 'search', maxLength: 120, autocomplete: 'off', placeholder: 'Nome ou marca', enterkeyhint: 'search' }), achados = el('ul', { class: 'achados' }), vozMais = el('p', { class: 'so-leitor', role: 'status' });
$('#itens').after(el('div', { class: 'mais-itens' }, el('label', { htmlFor: 'mais' }, 'Incluir mais um produto'), campoMais, achados, vozMais));
async function procurarMais() {
  const q = campoMais.value.trim(); if (q.length < 2) { achados.replaceChildren(); vozMais.textContent = ''; return; }
  const { produtos } = await loja, r = buscar(produtos, q), lista = r.lista.slice(0, 5); if (q !== campoMais.value.trim()) return;
  const feito = (texto) => { campoMais.value = ''; achados.replaceChildren(); campoMais.focus(); avisar(texto); }, sintoma = !lista.length && eSintoma(q);
  achados.replaceChildren(...lista.map((p) => el('li', {}, el('span', {}, p.nome, el('small', {}, p.detalhe)), el('b', {}, reais(p.preco)), p.disponivel ? el('button', { type: 'button', class: 'botao claro', 'aria-label': `Incluir ${p.nome} no pedido`, onclick: () => { sacola.por(p.slug, 1); feito(`${p.nome} entrou no pedido`); } }, 'Incluir') : el('span', { class: 'sem' }, 'Em falta'))),
    sintoma ? el('li', { class: 'escrito' }, el('span', {}, 'Para sintomas, fale com o farmacêutico antes de escolher um remédio. O telefone está no topo.')) : el('li', { class: 'escrito' }, el('span', {}, lista.length ? 'Não é nenhum desses?' : r.semApresentacao ? 'Não encontrei essa apresentação.' : 'Não achei no site.', el('small', {}, 'O balcão procura e informa o preço.')), el('button', { type: 'button', class: 'elo', onclick: () => { sacola.escrever(q); feito('O balcão vai procurar para você'); } }, `Incluir “${q}”`)));
  vozMais.textContent = lista.length ? `${lista.length} ${lista.length === 1 ? 'produto encontrado' : 'produtos encontrados'}` : 'Nenhum produto encontrado';
}
campoMais.addEventListener('input', (e) => { e.stopPropagation(); procurarMais(); }); campoMais.addEventListener('change', (e) => e.stopPropagation());
campoMais.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); achados.querySelector('button')?.focus(); } if (e.key === 'Escape') { campoMais.value = ''; procurarMais(); } });
sacola.aoMudar(desenhar); aoMudarLoja(({ aberto, entrega }) => { bairros = entrega.bairros; desenhar(); situar(aberto); }); desenhar();
const situar = (aberto) => { $('#fechado').hidden = aberto; if (!enviando) $('#enviar').disabled = !aberto; };
loja.then(({ aberto, entrega }) => { bairros = entrega.bairros; situar(aberto); somar(); }).catch(() => {});
try { const g = JSON.parse(localStorage.getItem('vf-dados')); if (g) { CAMPOS.forEach((c) => { if (typeof g[c] === 'string') f.elements[c].value = g[c]; }); $('#lembrar').checked = true; } if (!v('bairro')) f.elements.bairro.value = sessionStorage.getItem('vf-bairro') ?? ''; } catch { /* sem dados salvos */ }
const mostrarPartes = () => { $('#endereco').hidden = f.elements.tipo.value !== 'entrega'; $('#caixa-troco').hidden = f.elements.pagamento.value !== 'dinheiro'; };
f.addEventListener('change', () => { mostrarPartes(); somar(); if (v('troco')) verTroco(); });
// Sair para olhar um produto e voltar não apaga o que já foi escrito. Vale só nesta aba e some ao enviar.
const GUARDA = ['tipo', 'pagamento', 'troco', 'obs', ...CAMPOS], rascunho = { ler() { try { return JSON.parse(sessionStorage.getItem('vf-rascunho')); } catch { return null; } }, gravar() { try { sessionStorage.setItem('vf-rascunho', JSON.stringify(Object.fromEntries(GUARDA.map((c) => [c, f.elements[c].value])))); } catch { /* sem armazenamento */ } } };
const escrito = rascunho.ler(); if (escrito && !copia.ler()) for (const c of GUARDA) if (typeof escrito[c] === 'string' && (escrito[c] || c !== 'cidade')) f.elements[c].value = escrito[c];
for (const n of ['input', 'change']) f.addEventListener(n, () => { if (!enviando) rascunho.gravar(); });
// ---- Cópia de um pedido antigo: tudo vem preenchido e continua editável ----
const antigo = copia.ler();
if (antigo) {
  const CASAS = ['tipo', 'pagamento', ...CAMPOS]; for (const c of CASAS) { const x = c === 'tipo' || c === 'pagamento' ? antigo[c] : antigo.dados?.[c]; if (typeof x === 'string' && x) f.elements[c].value = c === 'telefone' ? mostrarTelefone(x.replace(/\D/g, '')) : x; else if (antigo.dados && antigo.tipo === 'entrega' && c === 'complemento') f.elements[c].value = ''; }
  $('#titulo-compra').textContent = 'Pedir de novo'; document.title = 'Pedir de novo | Vital Farma';
  $('#copia').replaceChildren(...[el('p', {}, `Cópia do pedido ${antigo.codigo}, de ${dataCurta(antigo.criado)}, com os preços de hoje. Mude o que quiser e envie.`), antigo.recados?.length ? el('ul', {}, antigo.recados.map((r) => el('li', {}, r.texto))) : null, el('button', { type: 'button', class: 'elo', onclick: () => { copia.apagar(); sacola.limpar(); location.href = '/pedidos'; } }, 'Descartar esta cópia')].filter(Boolean)); $('#copia').hidden = false;
  // No celular, quem só quer repetir envia daqui, sem rolar tudo. A barra some quando o botão principal aparece.
  const ja = el('button', { type: 'button', class: 'botao', onclick: () => { $('#enviar').scrollIntoView({ block: 'center' }); f.requestSubmit(); } }, $('#enviar-rotulo').textContent), valor = el('strong'), nome = el('span'), barra = el('div', { class: 'barra-copia', role: 'group', 'aria-label': 'Enviar a cópia' }, el('p', {}, nome, valor), ja);
  f.append(barra); const copiarTotal = () => { nome.textContent = $('#rotulo-total').textContent; valor.textContent = $('#total').textContent; ja.disabled = $('#enviar').disabled; ja.textContent = $('#enviar-rotulo').textContent; };
  new MutationObserver(copiarTotal).observe($('.resumo'), { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled'] }); copiarTotal();
  new IntersectionObserver(([e]) => { barra.classList.toggle('some', e.isIntersecting || e.boundingClientRect.top < 0); }).observe($('#enviar'));
  // Quem sai para escolher outro produto volta e encontra o endereço já mudado
  const anotar = () => { if (!enviando && !$('#copia').hidden) copia.guardar({ ...antigo, tipo: v('tipo'), pagamento: v('pagamento'), dados: Object.fromEntries(CAMPOS.map((c) => [c, v(c)])) }); }; f.addEventListener('input', anotar); f.addEventListener('change', anotar);
}
mostrarPartes();
// ---- O que já está preenchido aparece em uma linha, com "Mudar" ao lado ----
const PARTES = [
  ['#s-receber', 'Mudar', () => (v('tipo') === 'retirada' ? 'Retirar na loja, Estrada Cristiano Kraemer, 71' : v('rua') && v('numero') && v('bairro') && v('cidade') ? `Tele-entrega em ${v('rua')}, ${v('numero')}, ${v('bairro')}${v('complemento') ? ` (${v('complemento')})` : ''}` : null)],
  ['#s-dados', 'Mudar ou deixar recado', () => (v('nome').length > 1 && v('telefone').replace(/\D/g, '').length >= 10 ? `${v('nome')}, ${v('telefone')}` : null)],
  ['#s-pagar', 'Mudar', () => (v('pagamento') ? `${PAGAMENTO[v('pagamento')]}${v('pagamento') === 'dinheiro' ? (v('troco') ? `, troco para ${v('troco')}` : ', sem pedir troco') : ''}` : null)]
];
const abrir = (s, focar) => { s.classList.remove('dobrado'); s.querySelector('.dobra')?.remove(); if (focar) (s.querySelector('input:checked') ?? s.querySelector('input'))?.focus(); };
if (antigo || $('#lembrar').checked) for (const [alvo, rotulo, texto] of PARTES) {
  const s = $(alvo), t = texto(); if (!t || (alvo === '#s-receber' && !antigo)) continue;
  s.classList.add('dobrado'); s.querySelector('h2, legend').after(el('p', { class: 'dobra' }, el('span', {}, t), el('button', { type: 'button', class: 'elo', 'aria-label': `${rotulo}: ${s.querySelector('h2, legend').textContent}`, onclick: () => abrir(s, true) }, rotulo)));
}
f.addEventListener('input', (e) => { e.target.removeAttribute('aria-invalid'); if (e.target.id !== 'troco') e.target.removeAttribute('aria-describedby'); somar(); });
const confirmar = botaoMoto($('#enviar'), $('#voz'));
// Com tudo preenchido, a sacolinha aparece no botão: está pronto para sair
const conferir = () => { $('#enviar').classList.toggle('completo', v('nome').length > 1 && v('telefone').replace(/\D/g, '').length >= 10 && (v('tipo') !== 'entrega' || Boolean(v('rua') && v('numero') && v('bairro') && v('cidade')))); };
f.addEventListener('input', conferir); f.addEventListener('change', conferir); conferir();
f.addEventListener('submit', async (e) => {
  e.preventDefault(); if (enviando) return; erro.textContent = '';
  const falhar = (m, campo) => { erro.textContent = m; const c = campo && f.elements[campo], parte = (c?.[0] ?? c)?.closest?.('.dobrado'); if (parte) abrir(parte); if (c?.focus) { c.setAttribute('aria-invalid', 'true'); c.setAttribute('aria-describedby', 'erro'); c.focus(); } else erro.scrollIntoView({ block: 'center' }); };
  const troco = v('pagamento') === 'dinheiro' && v('troco') ? lerReais(v('troco')) : null; if (verTroco()) { const s = $('#s-pagar'); if (s.classList.contains('dobrado')) abrir(s); return f.elements.troco.focus(); }
  if (area().caso === 'fora') return falhar('Esse bairro está fora da entrega. Escolha “Retirar na loja” ou fale com o balcão.', 'bairro');
  const b = $('#enviar'); enviando = true; b.setAttribute('aria-busy', 'true');
  try {
    const corpo = { itens: sacola.itens(), tipo: v('tipo'), endereco: v('tipo') === 'entrega' ? { rua: v('rua'), numero: v('numero'), bairro: v('bairro'), cidade: v('cidade'), complemento: v('complemento') } : null, pagamento: v('pagamento') || null, troco, nome: v('nome'), telefone: v('telefone'), obs: v('obs'), visto, vistoTaxa: area().taxa }, envio = pedir('/api/pedidos', { ...corpo, chave: chaveDe(corpo) });
    // A moto só sai de cena depois que o pedido existe de verdade: se der erro, o botão volta e mostra o motivo
    await Promise.race([envio, new Promise((r) => setTimeout(r, 300))]); confirmar.sair(v('tipo') === 'retirada'); const { token, codigo, acesso } = await envio;
    meus.guardar(token, codigo, acesso); try { sessionStorage.removeItem('vf-envio'); sessionStorage.removeItem('vf-rascunho'); copia.apagar(); if ($('#lembrar').checked) localStorage.setItem('vf-dados', JSON.stringify(Object.fromEntries(CAMPOS.map((c) => [c, v(c)])))); else localStorage.removeItem('vf-dados'); } catch { /* sem armazenamento */ }
    await confirmar.confirmar(); sacola.limpar(); location.href = `/pedido/${token}`;
  } catch (x) { enviando = false; confirmar.voltar(); b.removeAttribute('aria-busy'); if (x.status === 409 || x.campo === 'itens') await recarregarLoja(); falhar(x.status === 0 ? 'A conexão caiu e não sei se o pedido chegou. Toque de novo: se já tiver chegado, ele não se repete.' : x.message, x.campo); }
});
// Voltar pelo navegador depois do pedido não pode mostrar o botão verde de novo
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
