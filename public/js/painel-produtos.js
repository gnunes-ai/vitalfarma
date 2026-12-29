import { $, $$, el, lerReais } from './util.js';
import { avisar, icone, procurar } from './comum.js';
import { cartao, foto, reais, selo } from './modelos.js';
import { rotulo } from './precos.js';
import { lerMedidas } from './medidas.js';
import { abrirGaveta, avisarVoltando, campo, chamar, chave, dinheiro, dono, gaveta, mostrarErro, perguntar, plural, segurar, tentar, vazio } from './painel-central.js';

const QUANDO = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
let casa = null, dados = { produtos: [], corredores: [] }, filtro = 'todos', q = '';
const FILTROS = { todos: ['Todos', () => true], falta: ['Em falta', (p) => !p.disponivel], desconto: ['Com desconto', (p) => p.desconto], rascunho: ['Rascunhos', (p) => !p.publicado], dados: ['Dados a completar', (p) => p.faltam?.length], semfoto: ['Sem foto', (p) => !p.foto && !p.receita] };
export async function carregar() { dados = await chamar('/produtos'); return dados; }
export const tela = {
  async montar(raiz) {
    casa = raiz; await carregar();
    raiz.replaceChildren(
      el('div', { class: 'p-barra' }, el('div', { class: 'p-procura' }, icone('busca'), el('input', { class: 'entrada', type: 'search', id: 'p-q', placeholder: 'Buscar produto ou marca', 'aria-label': 'Buscar produto', value: q, autocomplete: 'off', oninput: (e) => { q = e.target.value; listar(); } })), dono() ? el('button', { type: 'button', class: 'botao', onclick: () => editar() }, icone('mais'), 'Novo produto') : null),
      el('div', { class: 'p-filtros', id: 'p-filtros' }), el('p', { class: 'p-dica' }, dono() ? 'Preço e falta daqui valem para a loja toda, na mesma hora. Para mudar um pedido só, faça isso dentro do pedido.' : 'Marque o que acabou ou voltou: vale para a loja toda, na mesma hora. Preço e cadastro são com o dono.'), el('ul', { class: 'p-produtos', id: 'p-lista' }));
    listar();
  },
  sair() { casa = null; },
  async aoMudarLoja() { if (!casa) return; const mexendo = casa.contains(document.activeElement) && document.activeElement.classList.contains('p-preco'); await carregar(); if (!mexendo) listar(); }
};
function listar() {
  if (!casa) return; const focado = document.activeElement?.closest?.('#p-lista li')?.dataset.slug, tipo = document.activeElement?.dataset?.papel;
  const opcoes = [...Object.entries(FILTROS).map(([k, [t, f]]) => [k, t, dados.produtos.filter(f).length]), ...dados.corredores.map((c) => [c.id, c.nome, dados.produtos.filter((p) => p.corredor === c.id).length])].filter(([k, , n]) => k === 'todos' || n);
  if (!opcoes.some(([k]) => k === filtro)) filtro = 'todos';
  $('#p-filtros').replaceChildren(...opcoes.map(([k, t, n]) => el('button', { type: 'button', class: k === 'falta' ? 'alerta' : '', 'aria-pressed': String(k === filtro), onclick: () => { filtro = k; listar(); $('#p-filtros [aria-pressed=true]').focus(); } }, t, el('b', {}, String(n)))));
  const base = dados.produtos.filter(FILTROS[filtro]?.[1] ?? ((p) => p.corredor === filtro)), l = q.trim() ? procurar(base, q.trim()) : base;
  $('#p-lista').replaceChildren(...(l.length ? l.map(linha) : [vazio(q ? `Nada com “${q}” aqui.` : 'Nada por aqui.', dono() && q ? el('button', { type: 'button', class: 'botao claro', onclick: () => editar(null, { nome: q }) }, `Cadastrar “${q}”`) : null)]));
  if (focado) $(`#p-lista [data-slug="${CSS.escape(focado)}"] ${tipo ? `[data-papel="${tipo}"]` : 'input'}`)?.focus();
}
function linha(p) {
  const mini = el('div', { class: `p-mini c-${p.corredor}` }); mini.innerHTML = foto(p, { largura: 56 });
  const tem = chave(p.disponivel ? 'Disponível' : 'Em falta', p.disponivel, (e) => disponibilizar(p, e.target.checked), { 'data-papel': 'tem', 'aria-label': `${p.nome} disponível` });
  const situacao = el('div', { class: 'p-selos' }); situacao.innerHTML = p.desconto ? selo(p) : '';
  const nome = el('div', { class: 'p-nome' }, el('strong', {}, p.nome), el('span', {}, `${p.detalhe}${p.corredor === 'remedios' ? (p.receita ? ' · com receita' : ' · sem receita') : ''}${p.publicado ? '' : ' · rascunho, fora do site'}`), p.publicado && p.noAr === false ? el('span', { class: 'ruim' }, `Fora do site. Falta: ${p.faltam.join(', ')}`) : null, situacao);
  if (!dono()) return el('li', { 'data-slug': p.slug, class: `equipe${p.disponivel ? '' : ' acabou'}` }, mini, nome, el('b', { class: 'p-valor' }, reais(p.preco)), tem);
  const salvar = el('button', { type: 'button', class: 'botao', hidden: true, onclick: gravar }, 'Salvar'), preco = el('input', { class: 'entrada p-preco', inputMode: 'decimal', value: dinheiro(p.preco), 'aria-label': `Preço de ${p.nome}`, 'data-papel': 'preco', oninput: () => { salvar.hidden = lerReais(preco.value) === p.preco; } });
  async function gravar() { const v = lerReais(preco.value); if (!v) { avisar('Confira o preço.'); preco.focus(); return; } if (!await grandeMudanca(p, v)) { preco.focus(); return; } preco.blur(); salvar.disabled = true; salvar.textContent = 'Salvando'; try { const novo = await chamar(`/produtos/${p.slug}`, { ...p, preco: v }); avisarVoltando(`${p.nome} em toda a loja: de ${reais(p.preco)} para ${reais(v)}`, 'Desfazer', async () => { await chamar(`/produtos/${p.slug}`, { ...p, versao: novo.versao }); avisar(`${p.nome} voltou para ${reais(p.preco)}`); await carregar(); listar(); }); } catch (e) { if (e.status === 409) { await carregar(); listar(); const x = dados.produtos.find((y) => y.slug === p.slug); avisar(`Não salvei ${reais(v)}: outra pessoa mudou ${p.nome} agora. Está em ${reais(x?.preco ?? p.preco)}${x?.disponivel === false ? ', em falta' : ''}.`, 8000); return; } salvar.disabled = false; salvar.textContent = 'Tentar de novo'; avisar(`Não publicado. ${e.message}`, 6000); return; } await carregar(); listar(); }
  preco.addEventListener('keydown', (e) => { if (e.key === 'Enter') gravar(); if (e.key === 'Escape') { preco.value = dinheiro(p.preco); salvar.hidden = true; } });
  return el('li', { 'data-slug': p.slug, class: p.disponivel ? '' : 'acabou' }, mini, nome, el('div', { class: 'p-preco-caixa' }, el('span', { 'aria-hidden': 'true' }, 'R$'), preco, salvar), tem, el('button', { type: 'button', class: 'p-editar', 'data-papel': 'editar', onclick: () => editar(p), 'aria-label': `Editar ${p.nome}` }, icone('editar'), el('span', {}, 'Editar')));
}
// Erro de digitação em preço aparece como mudança grande: confirma antes de valer para todo mundo
async function grandeMudanca(p, v) { const k = Math.round((v / p.preco - 1) * 100); return Math.abs(k) < 40 || perguntar(`Preço ${k > 0 ? 'sobe' : 'cai'} ${Math.abs(k)}%. Está certo?`, `${p.nome} passa de ${reais(p.preco)} para ${reais(v)} em toda a loja, agora.`, 'Está certo, publicar', 'Voltar e corrigir', { perigo: false }); }
export async function disponibilizar(p, tem) {
  try { await chamar(`/produtos/${p.slug}/disponivel`, { disponivel: tem }); avisarVoltando(tem ? `${p.nome} voltou para a loja toda` : `${p.nome} em falta em toda a loja`, 'Desfazer', async () => { await chamar(`/produtos/${p.slug}/disponivel`, { disponivel: !tem }); await carregar(); listar(); }); }
  catch (e) { avisar(`Não salvei. ${p.nome} continua ${p.disponivel ? 'disponível' : 'em falta'}. ${e.message}`, 7000); } await carregar().catch(() => {}); listar();
}

// Diminui a foto no próprio aparelho antes de enviar
async function preparar(arquivo) {
  if (arquivo.size > 25_000_000) throw new Error('Use uma foto de até 25 MB.');
  const img = await createImageBitmap(arquivo).catch(() => { throw new Error('Não consegui abrir essa foto. Use JPG, PNG ou WebP.'); });
  const k = Math.min(1, 800 / Math.max(img.width, img.height)), tela = el('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) }); tela.getContext('2d').drawImage(img, 0, 0, tela.width, tela.height);
  const virar = (t) => new Promise((r) => tela.toBlob(r, t, .86)); let b = await virar('image/webp'); if (b?.type !== 'image/webp') b = await virar(/png|webp/.test(arquivo.type) ? 'image/png' : 'image/jpeg'); return b;
}
async function enviarFoto(arquivo) {
  const b = await preparar(arquivo), r = await fetch('/api/painel/fotos', { method: 'POST', headers: { 'Content-Type': b.type }, body: b }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro ?? 'A foto não foi enviada. Tente de novo.'); return j.foto;
}

export function editar(p, inicio = {}) {
  const x = p ?? { nome: '', marca: '', detalhe: '', corredor: dados.corredores.some((c) => c.id === filtro) ? filtro : 'higiene', preco: 0, ativo: '', termos: '', receita: false, disponivel: true, publicado: true, registro: '', detentor: '', foto: null, vitrine: null, curto: '', ...inicio };
  let fotoAtual = x.foto; const erro = el('p', { class: 'erro', role: 'alert' }), previa = el('div', { class: 'previa', inert: true }), b = el('button', { class: 'botao' }, p ? 'Salvar e atualizar o site' : 'Pôr no site'); b.setAttribute('form', 'f-produto');
  const arquivo = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', class: 'so-leitor', id: 'c-foto', onchange: () => receber(arquivo.files[0]) });
  const solta = el('div', { class: 'p-foto' }, arquivo, el('label', { htmlFor: 'c-foto', class: 'botao claro' }, icone('fotografia'), el('span', {}, x.foto ? 'Trocar foto' : 'Escolher foto')), el('button', { type: 'button', class: 'elo', id: 'f-tirar', hidden: !x.foto, onclick: () => { fotoAtual = null; ver(); } }, 'Tirar foto'), el('p', { class: 'nota' }, 'Fundo branco ou transparente fica melhor. Você também pode arrastar a foto para cá.'));
  solta.addEventListener('dragover', (e) => { e.preventDefault(); solta.classList.add('sobre'); }); solta.addEventListener('dragleave', () => solta.classList.remove('sobre')); solta.addEventListener('drop', (e) => { e.preventDefault(); solta.classList.remove('sobre'); receber(e.dataTransfer.files[0]); });
  async function receber(a) { if (!a) return; erro.textContent = ''; solta.setAttribute('aria-busy', 'true'); try { fotoAtual = await enviarFoto(a); ver(); } catch (e) { erro.textContent = e.message; } solta.removeAttribute('aria-busy'); arquivo.value = ''; }
  const corredor = el('select', { class: 'entrada', id: 'c-corredor', name: 'corredor' }, dados.corredores.map((c) => el('option', { value: c.id, selected: c.id === x.corredor }, c.nome)));
  const receita = chave('Vendido só com receita', x.receita, ver, { name: 'receita' }), termos = campo('termos', 'Outras palavras de busca', { value: x.termos, maxLength: 160 }, { dica: 'Como o cliente chama o produto. Exemplo: pasta de dente.' }), ativo = campo('ativo', 'Princípio ativo', { value: x.ativo, maxLength: 120 });
  const sanitario = el('div', { class: 'campos' }, campo('registro', 'Registro na Anvisa', { value: x.registro, maxLength: 20, inputMode: 'numeric' }, { classe: 'm3' }), campo('detentor', 'Detentor do registro', { value: x.detentor, maxLength: 80 }, { classe: 'm3' }), el('p', { class: 'nota' }, 'Copie da embalagem. Em branco, a ficha mostra “A confirmar com a farmácia”.'));
  const naVitrine = chave('Mostrar na prateleira da página inicial', x.vitrine != null, ver, { name: 'naVitrine' }), tamanho = el('div', { class: 'campos' }, el('div', { class: 'campo m3' }, el('label', { htmlFor: 'c-vitrine' }, 'Tamanho na prateleira'), el('input', { type: 'range', id: 'c-vitrine', name: 'vitrine', min: .2, max: 1, step: .02, value: x.vitrine ?? .7 })), campo('curto', 'Nome na etiqueta', { value: x.curto, maxLength: 22, placeholder: 'Nome curto' }, { classe: 'm3' }));
  const leitura = el('p', { class: 'nota leitura', role: 'status' }), velhas = el('ul', { class: 'versoes' }), antigas = p ? el('details', { class: 'd-mais', ontoggle: async () => { if (!antigas.open || velhas.childElementCount) return; const { versoes } = await tentar(() => chamar(`/produtos/${p.slug}/versoes`)) ?? { versoes: [] }; velhas.replaceChildren(...(versoes.length ? versoes.map((v) => el('li', {}, el('span', {}, el('strong', {}, reais(v.dados.preco)), ` ${v.dados.nome}, ${v.dados.detalhe}`, el('small', {}, `Valeu até ${QUANDO.format(v.em)}. Quem mudou: ${v.quem || 'não anotado'}`)), el('button', { type: 'button', class: 'botao claro', onclick: () => voltarPara(v) }, 'Voltar a esta'))) : [el('li', {}, 'Nenhuma mudança guardada ainda.')])); } }, el('summary', {}, 'Versões anteriores'), velhas) : '';
  async function voltarPara(v) { if (!await perguntar('Voltar a esta versão?', `${v.dados.nome} volta a custar ${reais(v.dados.preco)} em toda a loja. A versão de agora fica guardada aqui.`, 'Voltar a esta', 'Cancelar', { perigo: false })) return; await tentar(async () => { await chamar(`/produtos/${p.slug}`, { ...v.dados, versao: p.versao }); gaveta.close(); avisar(`${v.dados.nome}: versão anterior de volta`); }); await carregar(); listar(); }
  const f = el('form', { class: 'd-corpo', id: 'f-produto', noValidate: true, oninput: ver, onsubmit: mandar },
    el('div', { class: 'p-duas' }, previa, solta),
    el('div', { class: 'campos' }, campo('nome', 'Nome', { value: x.nome, maxLength: 90, required: true }, { classe: 'm6' }), campo('marca', 'Marca', { value: x.marca, maxLength: 50 }, { classe: 'm3' }), campo('detalhe', 'Apresentação', { value: x.detalhe, maxLength: 70, placeholder: '400 ml, 20 comprimidos' }, { classe: 'm3' }), leitura, campo('preco', 'Preço (R$)', { value: x.preco ? dinheiro(x.preco) : '', inputMode: 'decimal', placeholder: '0,00' }, { classe: 'm3' }), el('div', { class: 'campo m3' }, el('label', { htmlFor: 'c-corredor' }, 'Corredor'), corredor)),
    el('div', { class: 'p-chaves' }, chave('Disponível no site', x.disponivel, ver, { name: 'disponivel' }), chave('Publicado no site', x.publicado, ver, { name: 'publicado' }), receita, naVitrine), tamanho, ativo, sanitario, termos, antigas,
    p ? el('div', { class: 'p-perigo' }, segurar('Excluir produto', async () => { await chamar(`/produtos/${p.slug}/excluir`, {}); gaveta.close(); await carregar(); listar(); avisarVoltando(`${p.nome} saiu do site`, 'Desfazer', async () => { await chamar(`/produtos/${p.slug}/restaurar`, {}); await carregar(); listar(); avisar(`${p.nome} voltou`); }); }), el('p', { class: 'nota' }, 'Sai do site na hora. Os pedidos antigos continuam com ele.')) : '');
  const v = (n) => f.elements[n];
  function ler() { const saude = ['remedios', 'vitaminas'].includes(v('corredor').value), rec = v('receita').checked && v('corredor').value === 'remedios'; return { nome: v('nome').value, marca: v('marca').value, detalhe: v('detalhe').value, preco: lerReais(v('preco').value) ?? 0, corredor: v('corredor').value, ativo: saude ? v('ativo').value : '', termos: saude ? '' : v('termos').value, receita: rec, registro: v('registro').value, detentor: v('detentor').value, publicado: v('publicado').checked, disponivel: v('disponivel').checked, foto: fotoAtual, vitrine: v('naVitrine').checked && fotoAtual && !rec ? Number(v('vitrine').value) : null, curto: v('curto').value }; }
  function ver() {
    if (!f.isConnected && gaveta.contains(f)) return; const c = ler(), saude = ['remedios', 'vitaminas'].includes(c.corredor);
    receita.hidden = c.corredor !== 'remedios'; naVitrine.hidden = !fotoAtual || c.receita; tamanho.hidden = !c.vitrine; ativo.hidden = !saude; sanitario.hidden = c.corredor !== 'remedios'; b.textContent = !c.publicado ? 'Salvar rascunho' : p ? 'Salvar e atualizar o site' : 'Pôr no site'; termos.hidden = saude; solta.hidden = c.receita;
    const medidas = [...new Set(lerMedidas(`${c.nome} , ${c.detalhe}`, { cadastro: true }).exige.filter((y) => y.tipo !== 'numero').map((y) => y.escrito))], semTamanho = /fralda/i.test(c.nome) && !lerMedidas(c.nome, { cadastro: true }).exige.some((y) => y.tipo === 'tamanho'), semDose = c.corredor === 'remedios' && !/\d\s*(mg|mcg|g|ui|%|ml)\b/i.test(`${c.nome} ${c.detalhe}`);
    leitura.textContent = !c.nome ? '' : `${medidas.length ? `A busca entende: ${medidas.join(', ')}.` : 'A busca não achou dose, tamanho nem quantidade.'}${semTamanho ? ' Escreva o tamanho no nome (P, M, G).' : semDose ? ' Sem a dose, quem procurar por dose não encontra.' : ''}`;
    $('span', $('label', solta)).textContent = fotoAtual ? 'Trocar foto' : 'Escolher foto'; $('#f-tirar', solta).hidden = !fotoAtual;
    previa.innerHTML = `<p>No site vai ficar assim</p>${cartao({ ...c, slug: p?.slug ?? 'novo', nome: c.nome || 'Nome do produto', detalhe: c.detalhe || 'Apresentação', foto: c.receita ? null : c.foto, desconto: c.receita ? undefined : p?.desconto ?? undefined })}`;
  }
  async function mandar(e) { e.preventDefault(); erro.textContent = ''; $$('[aria-invalid]', f).forEach((i) => i.removeAttribute('aria-invalid')); const novos = ler(); if (p && novos.preco && !await grandeMudanca(p, novos.preco)) return v('preco').focus(); b.disabled = true; try { const novo = await chamar(p ? `/produtos/${p.slug}` : '/produtos', { ...novos, versao: p?.versao }); gaveta.close(); avisar(!novo.publicado ? `${novo.nome} salvo como rascunho, fora do site` : p ? `Publicado: ${novo.nome}` : `Publicado: ${novo.nome} já está no site`); await carregar(); listar(); } catch (y) { mostrarErro(f, erro, y); if (y.status === 409) { await carregar(); const x = dados.produtos.find((z) => z.slug === p.slug); if (x) erro.append(` Agora: ${reais(x.preco)}, ${x.disponivel ? 'disponível' : 'em falta'}. `, el('button', { type: 'button', class: 'elo', onclick: () => editar(x) }, 'Abrir com os valores atuais')); } } b.disabled = false; }
  ver(); abrirGaveta(p ? 'Editar produto' : 'Novo produto', [f, el('div', { class: 'd-pe' }, p?.desconto ? el('p', { class: 'nota' }, `Desconto valendo: ${rotulo(p.desconto)}`) : '', erro, b)], null, { rascunho: true }); if (!p) v('nome').focus();
}
export const contagem = () => ({ falta: dados.produtos.filter((p) => !p.disponivel), total: plural(dados.produtos.length, 'produto', 'produtos') });
