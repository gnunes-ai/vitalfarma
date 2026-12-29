// Tela de quem entrega: o que está no balcão para levar e o que já está com a pessoa
import { $, el, pedir, aoVivo, hora, mostrarTelefone, reais } from './util.js';
import { avisar, icone } from './comum.js';
import { abrirGaveta, agora, definirSaida, estado, gaveta, plural } from './painel-central.js';
import { trocarSenha } from './painel-senha.js';

const raiz = '/api/entregas', listas = $('#listas'), entrada = () => location.replace('/painel');
const NAO_DEU = [['ausente', 'Ninguém atendeu'], ['endereco', 'Não achei o endereço'], ['recusou', 'O cliente não quis receber'], ['engano', 'Peguei por engano']];
definirSaida(entrada);

const botao = (classe, i, texto, onclick) => el('button', { type: 'button', class: `botao ${classe}`, onclick }, i ? icone(i) : null, texto);
const link = (href, i, texto, classe = 'claro') => el('a', { class: `botao ${classe}`, href, ...(href.startsWith('http') ? { target: '_blank', rel: 'noopener' } : {}) }, icone(i), texto);
const vencido = (p) => p.previsao && p.previsao < agora();
const prazo = (p) => (p.previsao ? el('span', { class: `r-prazo${vencido(p) ? ' ruim' : ''}` }, vencido(p) ? `era até ${hora(p.previsao)}` : `até ${hora(p.previsao)}`) : null);
const levar = (p) => (p.pagamento === 'dinheiro' && p.troco > p.total ? p.troco - p.total : 0);
const COMO = { pix: 'por Pix', cartao: 'no cartão', dinheiro: 'em dinheiro' };

async function agir(p, acao, corpo, b, pronto) {
  const erro = b.closest('.r-cartao')?.querySelector('.erro'); if (erro) erro.textContent = ''; b.disabled = true;
  try { await pedir(`${raiz}/${p.id}/${acao}`, corpo); navigator.vibrate?.(30); avisar(pronto); await buscar(); }
  catch (e) { if (e.status === 401) return entrada(); b.disabled = false; if (e.status === 409) { avisar(e.message, 4500); await buscar(); } else if (erro) erro.textContent = e.message; else avisar(e.message); }
}

// No balcão: escolher o que levar. O troco aparece aqui porque precisa sair da loja junto.
function paraLevar(p) {
  const troco = levar(p);
  return el('li', { class: 'r-cartao', 'data-id': p.id },
    el('div', { class: 'r-linha' }, el('div', {}, el('h3', {}, `${p.rua}, ${p.numero}`), el('p', {}, p.bairro)), prazo(p)),
    el('p', { class: 'r-sacola' }, el('b', {}, p.codigo), `${p.nome}, ${plural(p.volumes, 'item', 'itens')}`),
    troco ? el('p', { class: 'r-nota' }, icone('carteira'), `Leve ${reais(troco)} de troco`) : null, p.voltou ? el('p', { class: 'r-nota' }, icone('repetir'), `Voltou para a loja: ${p.voltou.toLowerCase()}`) : null,
    el('p', { class: 'erro', role: 'alert' }), p.saiu ? el('p', { class: 'nota' }, 'O balcão já marcou que saiu.') : null,
    botao('', 'moto', p.saiu ? 'Está comigo' : 'Saí para entregar', (e) => agir(p, 'pegar', {}, e.currentTarget, `${p.codigo} está com você`)));
}

// Com você: endereço, contato, quanto receber e o botão de entregue
function comigo(p, aberto) {
  const e = p.endereco, lugar = encodeURIComponent(`${e.rua}, ${e.numero}, ${e.bairro}, ${e.cidade}, RS`), troco = levar(p), erro = el('p', { class: 'erro', role: 'alert' }), pe = el('div', { class: 'r-pe' });
  const normal = () => { let certo = false, volta = 0; const b = botao('verde r-grande', 'certo', 'Entreguei', (x) => { const n = x.currentTarget; if (certo) { clearTimeout(volta); return agir(p, 'entreguei', {}, n, `${p.codigo} entregue`); } certo = true; n.lastChild.textContent = 'Toque de novo para confirmar'; n.classList.add('confirma'); volta = setTimeout(() => { certo = false; n.lastChild.textContent = 'Entreguei'; n.classList.remove('confirma'); }, 4000); });
    pe.replaceChildren(erro, b, el('button', { type: 'button', class: 'r-texto', onclick: () => { motivos(); $('button', pe).focus(); } }, 'Não deu para entregar')); };
  const motivos = () => pe.replaceChildren(el('p', { class: 'r-pergunta' }, 'O que aconteceu? O pedido volta para o balcão.'), ...NAO_DEU.map(([m, t]) => botao('claro', null, t, (x) => agir(p, 'devolver', { motivo: m }, x.currentTarget, `${p.codigo} voltou para o balcão`))), erro, el('button', { type: 'button', class: 'r-texto', onclick: () => { normal(); $('.r-texto', pe).focus(); } }, 'Cancelar'));
  normal();
  return el('li', { 'data-id': p.id }, el('details', { class: 'r-cartao r-meu', name: 'comigo', open: aberto },
    el('summary', {}, el('div', { class: 'r-linha' }, el('div', {}, el('h3', {}, `${e.rua}, ${e.numero}`), el('p', {}, e.bairro)), prazo(p))),
    e.complemento ? el('p', { class: 'r-forte' }, e.complemento) : null, p.obs ? el('p', { class: 'r-nota' }, icone('conversa'), p.obs) : null,
    link(`https://www.google.com/maps/dir/?api=1&destination=${lugar}`, 'pino', 'Abrir rota no mapa', ''),
    el('div', { class: 'r-receber' }, el('p', {}, `Receber ${COMO[p.pagamento] ?? ''}`), el('strong', {}, reais(p.total)), troco ? el('p', {}, `Cliente paga com ${reais(p.troco)}. Troco: ${reais(troco)}.`) : null),
    p.receita ? el('p', { class: 'r-nota' }, icone('receita'), 'Peça a receita na entrega.') : null,
    el('div', { class: 'r-cliente' }, el('p', {}, el('strong', {}, p.nome), el('span', {}, `${mostrarTelefone(p.telefone)}. Sacola ${p.codigo}, ${plural(p.volumes, 'item', 'itens')}`)), el('div', { class: 'e-links' }, link(`tel:+55${p.telefone}`, 'fone', 'Ligar'), link(`https://wa.me/55${p.telefone}`, 'conversa', 'WhatsApp'))),
    pe));
}

// Cada cartão é reaproveitado enquanto não muda: a tela atualiza sem fechar o que a pessoa abriu
const guardados = new Map(), calmo = matchMedia('(prefers-reduced-motion: reduce)');
function cartao(p, meu, fazer) { const marca = JSON.stringify([meu, p, vencido(p)]), tem = guardados.get(p.id); if (tem?.marca === marca) return tem.no; const no = fazer(); guardados.set(p.id, { marca, no }); if (antes && !tem) requestAnimationFrame(() => chegar(no)); return no; }
// Só o que acabou de chegar se mexe. O resto da lista fica parado.
const chegar = (no) => { if (!calmo.matches && no.isConnected) no.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.22, 1, .36, 1)' }); };
function mostrar(d) {
  const { balcao, comigo: meus, feitas } = d, vivos = new Set([...balcao, ...meus].map((p) => p.id)); for (const id of guardados.keys()) if (!vivos.has(id)) guardados.delete(id);
  const grupo = (id, titulo, n, ...f) => el('section', { class: 'r-grupo', 'aria-labelledby': id }, el('h2', { id }, titulo, n ? el('b', {}, String(n)) : null), ...f);
  const abertos = new Set([...listas.querySelectorAll('details[open]')].map((x) => x.closest('[data-id]')?.dataset.id)), algum = meus.some((p) => abertos.has(String(p.id)));
  const nosMeus = meus.map((p, i) => cartao(p, true, () => comigo(p, abertos.has(String(p.id)) || (!algum && i === 0)))); if (!algum && nosMeus[0]) $('details', nosMeus[0]).open = true;
  const dinheiro = feitas.filter((f) => f.pagamento === 'dinheiro').reduce((s, f) => s + f.total, 0), foco = document.activeElement;
  listas.replaceChildren(...[
    meus.length ? grupo('g-meus', 'Com você', meus.length, el('ul', {}, nosMeus)) : null,
    balcao.length ? grupo('g-balcao', 'No balcão', balcao.length, el('ul', {}, balcao.map((p) => cartao(p, false, () => paraLevar(p))))) : null,
    !meus.length && !balcao.length ? el('div', { class: 'r-vazio' }, icone('moto'), el('h2', {}, 'Nenhuma entrega agora'), el('p', {}, 'Quando houver uma, ela aparece aqui sozinha.')) : null,
    feitas.length ? el('details', { class: 'r-feitas', open: abertasFeitas }, el('summary', { onclick: () => { abertasFeitas = !abertasFeitas; } }, el('span', {}, plural(feitas.length, 'entrega feita hoje', 'entregas feitas hoje')), dinheiro ? el('b', {}, `${reais(dinheiro)} em dinheiro`) : null), el('ul', {}, feitas.map((f) => el('li', {}, el('b', {}, f.codigo), el('span', {}, hora(f.em)), el('span', {}, `${reais(f.total)} ${COMO[f.pagamento] ?? ''}`))))) : null].filter(Boolean));
  listas.removeAttribute('aria-busy'); if (foco?.isConnected && foco !== document.activeElement) foco.focus({ preventScroll: true });
  document.title = `${balcao.length ? `(${balcao.length}) ` : ''}Entregas | Vital Farma`;
}
let abertasFeitas = false, antes = '';
async function buscar() {
  try {
    const d = await pedir(raiz); estado.desvio = d.agora - Date.now(); estado.conta = d.conta; conta(d); $('#conexao').hidden = true;
    const s = JSON.stringify([d.balcao, d.comigo, d.feitas, [...d.balcao, ...d.comigo].map(vencido)]); if (s !== antes) { mostrar(d); antes = s; } return true;
  } catch (e) {
    if (e.status === 401 || e.status === 403) { entrada(); return false; } // sessão vencida, conta encerrada ou conta que não é de entregador
    if (antes) $('#conexao').hidden = false; else listas.replaceChildren(el('div', { class: 'r-vazio' }, icone('alerta'), el('h2', {}, 'Não consegui abrir a lista'), el('p', {}, e.message), botao('', null, 'Tentar de novo', async () => { if (await buscar()) comecar(); }))); return false;
  }
}
function conta(d) {
  const b = $('#conta'); b.hidden = false; if (b.dataset.nome !== d.conta.nome) { b.dataset.nome = d.conta.nome; b.replaceChildren(el('span', {}, d.conta.nome), el('i', { class: 'rosto entrega', 'aria-hidden': 'true' }, d.conta.nome[0].toUpperCase())); b.setAttribute('aria-label', `Conta de ${d.conta.nome}`); }
  const tem = $('#trocar-aviso'); if (!d.trocarSenha) tem?.remove(); else if (!tem) $('#conexao').after(el('button', { type: 'button', class: 'r-faixa', id: 'trocar-aviso', onclick: trocarSenha }, icone('cadeado'), 'Sua senha é provisória. Crie a sua agora.'));
}
$('#conta').addEventListener('click', () => abrirGaveta(estado.conta.nome, [el('div', { class: 'd-corpo p-mais' }, el('p', { class: 'nota' }, 'Conta de entregador'), el('button', { type: 'button', onclick: trocarSenha }, icone('cadeado'), 'Trocar senha'), el('button', { type: 'button', onclick: async () => { gaveta.close(); await pedir('/api/painel/sair', {}).catch(() => {}); entrada(); } }, icone('sair'), 'Sair'))]));
let ouvindo = false; function comecar() { if (ouvindo) return; ouvindo = true; aoVivo(`${raiz}/eventos`, buscar, (ok) => { if (!ok) buscar(); }); setInterval(buscar, 60_000); }
if (await buscar()) comecar();
