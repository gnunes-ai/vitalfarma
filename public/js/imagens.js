// Arrastar uma foto com o mouse cria uma cópia fantasma dela. Aqui não serve para nada, então não começa.
// Prateleira e trilho têm o próprio arrasto, e soltar um arquivo de fora no painel continua valendo.
document.addEventListener('dragstart', (e) => { const n = e.target instanceof Element ? e.target : null; if (n?.closest('img, svg, picture') || n?.querySelector('img, svg, picture')) e.preventDefault(); });
