// Resposta dos botões. O desenho está em botoes.css; aqui só dizemos onde o mouse entrou, saiu ou apertou.
const calmo = matchMedia('(prefers-reduced-motion: reduce)');
const alvo = (e) => e.target.closest?.('a, button');

function marcar(b, e) {
  const r = b.getBoundingClientRect(); if (!r.width || !r.height) return;
  const em = (v, t) => `${Math.max(0, Math.min(100, v / t * 100)).toFixed(1)}%`;
  b.style.setProperty('--mx', em(e.clientX - r.left, r.width)); b.style.setProperty('--my', em(e.clientY - r.top, r.height));
}
// A gota nasce por onde o mouse entra e escorre para onde ele sai
for (const tipo of ['pointerover', 'pointerout']) document.addEventListener(tipo, (e) => {
  const b = alvo(e); if (b && e.pointerType === 'mouse' && !b.contains(e.relatedTarget)) marcar(b, e);
}, { passive: true });

document.addEventListener('pointerdown', (e) => {
  const b = alvo(e); if (!b || b.disabled || e.button) return;
  // No mouse a gota já está cheia: mudar o centro agora não aparece, e a onda sai do ponto do clique
  marcar(b, e); onda(b);
}, { passive: true });
// Enter e espaço: a onda sai do meio
document.addEventListener('keydown', (e) => {
  const b = alvo(e); if (!b || e.repeat || (e.key !== 'Enter' && !(e.key === ' ' && b.tagName === 'BUTTON'))) return;
  b.style.removeProperty('--mx'); b.style.removeProperty('--my'); onda(b);
});
function onda(b) {
  if (calmo.matches) return;
  try { b.animate({ '--onda': ['0%', '100%'], '--onda-forca': [.38, 0] }, { duration: 620, easing: 'cubic-bezier(.2, .7, .3, 1)' }); } catch { /* navegador antigo: fica só o apertar */ }
}
