// Fim da abertura: em vez de um corte reto, o rosa escorre como xarope. Ondula devagar e estica um pouco com a rolagem.
// O movimento é pintado num canvas: mexer no SVG a cada quadro fazia o navegador recalcular a página inteira.
const PONTOS = 14;

export function borda(caixa, calmo) {
  if (!caixa) return;
  const svg = caixa.querySelector('svg'), [fundo, frente] = svg.querySelectorAll('path'), tela = calmo ? null : document.createElement('canvas'), g = tela?.getContext('2d'), cores = [fundo, frente].map((p) => getComputedStyle(p).fill);
  let escala = 1;
  let W = 0, H = 0, tempo = 0, antes = 0, laco = 0, visivel = false, estica = 0, impulso = 0, rolou = scrollY;

  // Duas ondas largas de ritmos diferentes: o desenho nunca se repete igual. "puxa" desce mais no meio, como líquido pesado.
  const altura = (x, fase, base) => {
    const voltas = W < 720 ? .8 : 1.25, a = Math.sin(x * Math.PI * 2 * voltas + tempo * .42 + fase), b = Math.sin(x * Math.PI * 2 * voltas * 1.7 - tempo * .3 + fase * 2.1);
    return H * Math.min(1, Math.max(.04, base + a * .19 + b * .09 + estica * Math.sin(Math.PI * x)));
  };
  function linha(fase, base) {
    const p = Array.from({ length: PONTOS + 1 }, (_, i) => [i / PONTOS * W, altura(i / PONTOS, fase, base)]), n = (v) => v.toFixed(1);
    let d = `M0 0V${n(p[0][1])}`;
    // Curva que passa macia por todos os pontos
    for (let i = 0; i < PONTOS; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], e = p[Math.min(PONTOS, i + 2)]; d += `C${n(b[0] + (c[0] - a[0]) / 6)} ${n(b[1] + (c[1] - a[1]) / 6)} ${n(c[0] - (e[0] - b[0]) / 6)} ${n(c[1] - (e[1] - b[1]) / 6)} ${n(c[0])} ${n(c[1])}`; }
    return `${d}V0Z`;
  }
  const desenhar = () => {
    const d = [linha(2.4, .6), linha(0, .38)]; if (!g) { fundo.setAttribute('d', d[0]); frente.setAttribute('d', d[1]); return; }
    g.setTransform(escala, 0, 0, escala, 0, 0); g.clearRect(0, 0, W, H); d.forEach((x, i) => { g.fillStyle = cores[i]; g.fill(new Path2D(x)); });
  };
  const medir = () => { W = caixa.clientWidth; H = caixa.clientHeight; if (g) { escala = Math.min(devicePixelRatio || 1, 2); tela.width = Math.round(W * escala); tela.height = Math.round(H * escala); } else svg.setAttribute('viewBox', `0 0 ${W} ${H}`); desenhar(); };
  function quadro(agora) {
    const dt = Math.min((agora - (antes || agora)) / 1000, .04); antes = agora; tempo += dt;
    if (dt) {
      const alvo = Math.max(-.22, Math.min(.3, (scrollY - rolou) / dt / 5200)); // rápido estica mais, com limite
      impulso += ((alvo - estica) * 34 - impulso * 7.5) * dt; estica += impulso * dt; // mola macia: passa um pouco do ponto e assenta
    }
    rolou = scrollY; desenhar(); laco = visivel ? requestAnimationFrame(quadro) : 0;
  }
  if (g) svg.replaceWith(tela); medir(); new ResizeObserver(medir).observe(caixa);
  if (!calmo) new IntersectionObserver(([e]) => { visivel = e.isIntersecting; if (visivel && !laco) { antes = 0; rolou = scrollY; laco = requestAnimationFrame(quadro); } }, { rootMargin: '80px' }).observe(caixa);
}
