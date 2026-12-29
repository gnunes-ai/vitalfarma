import { $, el, pedir, aoVivo } from './util.js';
import { avisar, icone } from './comum.js';
import { abrirGaveta, chamar, definirSaida, dono, estado, gaveta, guarda, vazio } from './painel-central.js';
import * as pedidos from './painel-pedidos.js';
import * as produtos from './painel-produtos.js';
import * as descontos from './painel-descontos.js';
import * as resumo from './painel-resumo.js';
import * as gestao from './painel-gestao.js';

// só: 'dono' esconde o que o servidor também recusa. fora: vai para "Mais" no celular
const TELAS = [
  { id: 'resumo', nome: 'Resumo', icone: 'painel', tela: resumo.tela, so: 'dono' }, { id: 'pedidos', nome: 'Pedidos', icone: 'quadro', tela: pedidos.tela }, { id: 'produtos', nome: 'Produtos', icone: 'remedios', tela: produtos.tela },
  { id: 'descontos', nome: 'Descontos', icone: 'desconto', tela: descontos.tela, so: 'dono' }, { id: 'historico', nome: 'Histórico', icone: 'historico', tela: gestao.historico, fora: true }, { id: 'equipe', nome: 'Equipe', icone: 'equipe', tela: gestao.equipe, so: 'dono', fora: true }, { id: 'ajustes', nome: 'Loja e entrega', icone: 'ajustes', tela: gestao.ajustes, so: 'dono', fora: true }
];
let atual = null, parar = null;
const minhas = () => TELAS.filter((t) => !t.so || dono());

// ---- Entrada ----
definirSaida(telaDeEntrada);
async function telaDeEntrada() {
  if (!$('#entrada').hidden) return; parar?.(); parar = null; atual?.tela.sair(); atual = null; pedidos.semVistos(); estado.conta = null; estado.pedidos = []; $('#conteudo').replaceChildren(); if (gaveta.open) gaveta.close(); gaveta.replaceChildren(); $('#comanda').replaceChildren();
  $('#painel').hidden = true; $('#entrada').hidden = false; document.title = 'Balcão | Vital Farma';
  if (matchMedia('(min-width: 720px)').matches) $('#usuario').focus();
  const { contas = [] } = await pedir('/api/demonstracao').catch(() => ({})); $('#demo').hidden = !contas.length;
  $('#demo-contas').replaceChildren(...contas.map((c) => el('button', { type: 'button', class: 'botao claro', onclick: () => { $('#usuario').value = c.usuario; $('#senha').value = c.senha; $('#entrar').requestSubmit(); } }, icone(c.papel === 'dono' ? 'painel' : c.papel === 'entrega' ? 'moto' : c.usuario === 'farmaceutico' ? 'receita' : 'pessoa'), c.papel === 'dono' ? 'Dono' : c.papel === 'entrega' ? 'Entregador' : c.usuario === 'farmaceutico' ? 'Farmacêutico' : 'Funcionário')));
}
// A entrada é a mesma para todos. Quem entrega vai para a tela dele e nunca carrega o painel.
const soEntrega = () => { parar?.(); location.replace('/entregas'); };
$('#entrar').addEventListener('submit', async (e) => {
  e.preventDefault(); const b = $('#bt-entrar'); if (b.disabled) return; $('#erro-entrar').textContent = ''; b.disabled = true; b.textContent = 'Entrando'; acordar();
  try { const { conta } = await pedir('/api/entrar', { usuario: $('#usuario').value, senha: $('#senha').value }); $('#senha').value = ''; if (conta.papel === 'entrega') return soEntrega(); await comecar(); } catch (x) { $('#erro-entrar').textContent = x.message; $('#senha').select(); }
  b.disabled = false; b.textContent = 'Entrar';
});
$('#ver-senha').addEventListener('click', (e) => { const v = $('#senha').type === 'password'; $('#senha').type = v ? 'text' : 'password'; e.currentTarget.setAttribute('aria-pressed', String(v)); e.currentTarget.setAttribute('aria-label', v ? 'Esconder senha' : 'Mostrar senha'); });
async function sair() { if (gaveta.open) gaveta.close(); await pedir('/api/painel/sair', {}).catch(() => {}); telaDeEntrada(); }

// ---- Menu ----
function menu() {
  const itens = minhas(), botao = (t) => el('a', { href: `#${t.id}`, 'data-tela': t.id, class: t.fora ? 'fora' : '' }, icone(t.icone), el('span', {}, t.nome), t.id === 'pedidos' ? el('b', { id: 'n-novos', hidden: true }) : null);
  $('#nav').replaceChildren(...itens.map(botao), el('button', { type: 'button', class: 'so-celular', id: 'mais' , onclick: mais }, icone('ajustes'), el('span', {}, 'Mais')));
  $('#conta').replaceChildren(el('span', { class: `rosto ${estado.conta.papel}`, 'aria-hidden': 'true' }, estado.conta.nome[0].toUpperCase()), el('div', {}, el('strong', {}, estado.conta.nome), el('span', {}, dono() ? 'Gerencia a loja' : estado.conta.crf ? 'Confere receitas' : 'Atendimento')), el('button', { type: 'button', class: 'p-icone', 'aria-label': 'Trocar senha', onclick: gestao.trocarSenha }, icone('cadeado'), el('span', {}, 'Senha')), el('button', { type: 'button', class: 'p-icone', onclick: sair }, icone('sair'), el('span', {}, 'Sair')));
}
function mais() {
  const ir = (t) => el('button', { type: 'button', onclick: () => { gaveta.close(); location.hash = t.id; } }, icone(t.icone), t.nome);
  abrirGaveta(estado.conta.nome, [el('div', { class: 'd-corpo p-mais' }, el('p', { class: 'nota' }, dono() ? 'Conta de dono' : 'Conta de funcionário'), ...minhas().filter((t) => t.fora).map(ir), el('button', { type: 'button', onclick: gestao.trocarSenha }, icone('cadeado'), 'Trocar senha'), el('button', { type: 'button', onclick: sair }, icone('sair'), 'Sair'))]);
}
async function abrirTela() {
  if (!estado.conta) return; const t = minhas().find((x) => x.id === location.hash.slice(1)) ?? minhas()[0]; if (t === atual) return;
  atual?.tela.sair(); atual = t; $('#titulo').textContent = t.nome; for (const a of document.querySelectorAll('[data-tela]')) if (a.dataset.tela === t.id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); $('#mais').classList.toggle('aqui', Boolean(t.fora));
  const raiz = el('div', { class: `v-${t.id}` }); $('#conteudo').replaceChildren(raiz); scrollTo(0, 0);
  numeros(); try { await t.tela.montar(raiz); } catch (e) { if (e.status !== 401) raiz.replaceChildren(vazio(e.message, el('button', { type: 'button', class: 'botao', onclick: () => { atual = null; abrirTela(); } }, 'Tentar de novo'))); }
}
addEventListener('hashchange', abrirTela);

// ---- Dados ao vivo ----
async function comecar() {
  if (!await estado.atualizar()) return; $('#entrada').hidden = true; $('#painel').hidden = false; menu(); numeros(); await abrirTela();
  parar?.(); parar = aoVivo('/api/painel/eventos', async (e) => { if (e?.data?.includes('loja')) { atual?.tela.aoMudarLoja?.(); if (atual?.id !== 'produtos') await estado.atualizar(); } else { await estado.atualizar(); atual?.tela.aoMudar?.(); if (atual?.id === 'equipe') atual.tela.montar($('.v-equipe')); } }, (ok) => { $('#conexao').hidden = ok; });
  conferirSom();
}
function numeros() { const n = estado.pedidos.filter((p) => p.status === 'novo').length, vez = pedidos.naSuaVez(), b = $('#n-novos'); if (b) { b.hidden = !vez; b.textContent = String(vez); b.setAttribute('aria-label', `${vez} para aceitar`); } // o mesmo número da etapa "Novos"
  const s = $('#espera'); s.hidden = !n || atual?.id === 'pedidos'; s.querySelector('span').textContent = n === 1 ? '1 pedido novo esperando' : `${n} pedidos novos esperando`; document.title = `${n ? `(${n}) ` : ''}Balcão | Vital Farma`; }
estado.atualizar = async () => {
  try {
    const d = await chamar(''), mudouPapel = estado.conta && estado.conta.papel !== d.conta.papel; Object.assign(estado, { conta: d.conta, pedidos: d.pedidos, hoje: d.hoje, aberto: d.aberto, demonstracao: d.demonstracao, entregadores: d.entregadores, bairros: d.bairros, desvio: d.agora - Date.now() }); $('#treino').hidden = !d.demonstracao;
    $('#aberto').checked = d.aberto; $('#aberto-texto').textContent = d.aberto ? 'Recebendo pedidos' : 'Pedidos pausados'; $('#pausado').hidden = d.aberto;
    if (d.trocarSenha && !$('#trocar-aviso')) $('#conexao').before(el('button', { type: 'button', class: 'p-faixa', id: 'trocar-aviso', onclick: gestao.trocarSenha }, icone('cadeado'), d.conta.provisoria ? 'Você está com uma senha provisória. Crie a sua agora.' : 'Você ainda usa a senha inicial. Troque agora.'));
    if (mudouPapel) { menu(); atual = null; abrirTela(); }
    if (pedidos.chegou()) tocar(); numeros(); return true;
  } catch (e) { if (e.status === 403) { soEntrega(); return false; } if (e.status !== 401 && $('#painel').hidden) { await telaDeEntrada(); $('#erro-entrar').textContent = e.message; } return false; }
};
async function abrirLoja(v) { try { await chamar('/aberto', { aberto: v }); avisar(v ? 'O site voltou a receber pedidos' : 'O site parou de receber pedidos'); } catch (x) { avisar(x.message); } await estado.atualizar(); }
$('#aberto').addEventListener('change', (e) => {
  if (e.target.checked) return abrirLoja(true); e.target.checked = true; const vivos = estado.pedidos.filter((p) => !['entregue', 'cancelado'].includes(p.status)).length;
  abrirGaveta('Pausar os pedidos do site?', [el('div', { class: 'd-corpo' }, el('p', {}, 'O site avisa que os pedidos estão pausados e mostra o telefone e o WhatsApp.'), el('p', {}, vivos ? `${vivos === 1 ? 'O pedido que já chegou continua' : `Os ${vivos} pedidos que já chegaram continuam`} no quadro e ${vivos === 1 ? 'precisa' : 'precisam'} ser atendidos.` : 'Não há pedidos em andamento agora.'), el('p', { class: 'nota' }, 'Você ainda pode lançar pedidos por telefone.')), el('div', { class: 'd-pe' }, el('button', { type: 'button', class: 'botao', onclick: async (x) => { x.currentTarget.disabled = true; await abrirLoja(false); gaveta.close(); } }, 'Pausar agora'), el('button', { type: 'button', class: 'botao claro', onclick: () => gaveta.close() }, 'Continuar recebendo'))]);
});
$('#lancar').addEventListener('click', pedidos.lancar);

// ---- Som ----
let audio = null; const som = { ligado: guarda('vf-som') !== 'nao', repete: guarda('vf-som-repete') !== 'nao', volume: Number(guarda('vf-som-volume')) || 70 };
function acordar() { if (!window.AudioContext) return; audio ??= new AudioContext(); audio.resume().then(conferirSom); }
addEventListener('pointerdown', acordar); addEventListener('keydown', acordar, { once: true });
// Navegador liberar o som não garante que alguém ouviu: a faixa só sai quando a pessoa confirma
let testou = false; const ouviu = () => guarda('vf-som-ouvi') === 'sim';
function conferirSom() {
  const toca = audio?.state === 'running', faixa = $('#acordar-som'); faixa.hidden = !som.ligado || $('#painel').hidden || (toca && ouviu());
  $('#som-diz').textContent = !toca ? 'O som está parado: pedido novo não vai tocar.' : testou ? 'Você ouviu o aviso?' : 'Dá para ouvir o aviso de pedido novo?';
  $('#som-tocar').textContent = testou && toca ? 'Tocar de novo' : 'Tocar agora'; $('#som-ouvi').hidden = !(testou && toca);
}
function mostrarSom() { const b = $('#som'); b.replaceChildren(icone(som.ligado ? 'som' : 'mudo'), el('span', {}, som.ligado ? 'Som ligado' : 'Som desligado')); b.classList.toggle('mudo', !som.ligado); b.setAttribute('aria-label', `${som.ligado ? 'Som ligado' : 'Som desligado'}. Abrir opções`); $('#som-ligado').checked = som.ligado; $('#som-repete').checked = som.repete; $('#som-repete').disabled = !som.ligado; $('#som-volume').value = som.volume; conferirSom(); }
$('#som-ligado').addEventListener('change', (e) => { som.ligado = e.target.checked; guarda('vf-som', som.ligado ? 'sim' : 'nao'); mostrarSom(); if (som.ligado) tocar(); });
$('#som-repete').addEventListener('change', (e) => { som.repete = e.target.checked; guarda('vf-som-repete', som.repete ? 'sim' : 'nao'); });
$('#som-volume').addEventListener('change', (e) => { som.volume = Number(e.target.value); guarda('vf-som-volume', String(som.volume)); tocar(true); });
$('#som-teste').addEventListener('click', () => tocar(true)); $('#som-tocar').addEventListener('click', () => { acordar(); setTimeout(() => { tocar(true); testou = true; conferirSom(); }, 80); }); $('#som-ouvi').addEventListener('click', () => { guarda('vf-som-ouvi', 'sim'); conferirSom(); });
let ultimo = 0;
function tocar(teste = false) {
  if (!audio || audio.state !== 'running' || (!teste && !som.ligado)) return; ultimo = Date.now(); const v = (som.volume / 100) ** 1.6 * .5;
  [[659, 0], [880, .16], [1175, .32], [880, .62], [1175, .78]].forEach(([f, t]) => { const o = audio.createOscillator(), g = audio.createGain(), i = audio.currentTime + t; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.0001, i); g.gain.exponentialRampToValueAtTime(Math.max(.001, v), i + .02); g.gain.exponentialRampToValueAtTime(.0001, i + .4); o.connect(g).connect(audio.destination); o.start(i); o.stop(i + .42); });
}
// Repete a cada 15 s enquanto houver pedido novo sem atender e ninguém estiver com um pedido aberto
setInterval(() => { if (som.ligado && som.repete && !gaveta.open && !pedidos.atendendo() && Date.now() - ultimo > 14_000 && estado.pedidos.some((p) => p.status === 'novo')) tocar(); }, 1000);
mostrarSom(); $('#entrada').hidden = true;
pedir('/api/painel').then(comecar, (e) => { if (e.status === 403) return soEntrega(); telaDeEntrada(); if (e.status !== 401) $('#erro-entrar').textContent = e.message; });
