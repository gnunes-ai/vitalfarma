// Trocar a própria senha: o painel e a tela do entregador usam a mesma gaveta
import { $, el } from './util.js';
import { avisar } from './comum.js';
import { abrirGaveta, campo, chamar, estado, gaveta, mostrarErro } from './painel-central.js';

export const senhaCampo = (id, r, dica, auto = 'new-password') => campo(id, r, { type: 'password', autocomplete: auto, maxLength: 200 }, { dica });
export function trocarSenha() {
  const erro = el('p', { class: 'erro', role: 'alert' }), b = el('button', { class: 'botao' }, 'Trocar senha'); b.setAttribute('form', 'f-senha');
  const f = el('form', { class: 'd-corpo', id: 'f-senha', noValidate: true, onsubmit: async (e) => { e.preventDefault(); erro.textContent = ''; const v = (n) => f.elements[n].value; if (v('nova') !== v('outra')) { mostrarErro(f, erro, Object.assign(new Error('As duas senhas novas estão diferentes.'), { campo: 'outra' })); return; } b.disabled = true; try { await chamar('/senha', { atual: v('atual'), nova: v('nova') }); gaveta.close(); avisar('Senha trocada. Os outros aparelhos saíram.'); $('#trocar-aviso')?.remove(); } catch (y) { mostrarErro(f, erro, { message: y.message, campo: y.campo === 'senha' ? 'nova' : y.campo }); } b.disabled = false; } },
    el('input', { type: 'text', name: 'username', autocomplete: 'username', value: estado.conta.usuario, class: 'so-leitor', tabIndex: -1, 'aria-hidden': 'true', readOnly: true }), senhaCampo('atual', 'Senha atual', null, 'current-password'), senhaCampo('nova', 'Senha nova', 'Pelo menos 10 caracteres. Três palavras que só você conhece funcionam bem.'), senhaCampo('outra', 'Repita a senha nova'));
  abrirGaveta('Trocar senha', [f, el('div', { class: 'd-pe' }, erro, b)]); f.elements.atual.focus();
}
