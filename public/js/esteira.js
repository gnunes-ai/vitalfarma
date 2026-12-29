// Prateleira sem fim. Nenhum produto é duplicado: quem sai por um lado reaparece no outro.
export function esteira(vitrine, lista, setas, calmo) {
  const itens = [...lista.children]; let medidas = [], total = 0, largura = 0, recuo = 0; // recuo: espaço para a seta não cobrir o primeiro produto
  let x = 0, v = 0, alvo = null, laco = 0, antes = 0; // x cresce sem limite; só o desenho dá a volta
  let toque = null, arrastou = false;
  const volta = (n) => ((n % total) + total) % total;
  function medir() { const antigo = recuo; largura = vitrine.clientWidth; recuo = setas[0]?.offsetParent ? 84 : 0; x += antigo - recuo; let soma = 0; itens.forEach((li) => { li.style.width = ''; }); const larguras = itens.map((li) => Math.ceil(li.offsetWidth)); // largura inteira: sem fresta entre as etiquetas
    medidas = itens.map((li, i) => { const w = larguras[i]; li.style.width = `${w}px`; const  m = { ini: soma, w, fora: null }; soma += w; return m; }); total = soma; desenhar(); }
  function desenhar() {
    if (!total) return; const p = volta(x); lista.style.transform = `translate3d(${-p.toFixed(2)}px,0,0)`;
    medidas.forEach((m, i) => { const fora = m.ini + m.w < p; if (fora !== m.fora) { m.fora = fora; itens[i].style.transform = fora ? `translateX(${total}px)` : ''; } }); cortar(p);
  }
  // Produto cortado na borda não recebe toque nem foco: o "+" na tela é sempre do produto que está inteiro
  let porTecla = false;
  function cortar(p) {
    const parte = medidas.map((m) => { const a = m.ini + (m.fora ? total : 0) - p; return Math.max(0, Math.min(a + m.w, largura) - Math.max(a, 0)) / m.w; }), maior = Math.max(...parte);
    parte.forEach((f, i) => { const li = itens[i], corta = f < .9 && f < maior; if (li.classList.contains('cortado') !== corta) li.classList.toggle('cortado', corta); const trava = corta && !porTecla && !li.contains(document.activeElement); if (li.inert !== trava) li.inert = trava; });
  }
  // Pelo teclado todos continuam alcançáveis: o Tab destrava, e o produto em foco desliza inteiro para a tela
  document.addEventListener('keydown', (e) => { if (e.key === 'Tab' && !porTecla) { porTecla = true; itens.forEach((li) => { li.inert = false; }); } }, true);
  document.addEventListener('pointerdown', () => { if (porTecla) { porTecla = false; if (total) cortar(volta(x)); } }, true);
  function quadro(agora) {
    let dt = Math.min((agora - (antes || agora - 16)) / 1000, .05); antes = agora;
    if (alvo !== null) { while (dt > 0) { const h = Math.min(dt, .008); v += ((alvo - x) * 70 - v * 16.8) * h; x += v * h; dt -= h; } if (Math.abs(alvo - x) < .3 && Math.abs(v) < 4) { x = alvo; alvo = null; v = 0; } }
    else { const k = Math.exp(-dt / .36); x += v * .36 * (1 - k); v *= k; if (Math.abs(v) < 6) { v = 0; x = Math.round(x); } }
    desenhar(); laco = alvo !== null || v ? requestAnimationFrame(quadro) : 0;
  }
  const mover = () => { if (!laco) { antes = 0; laco = requestAnimationFrame(quadro); } };
  const irPara = (n) => { if (calmo) { x = n; v = 0; alvo = null; desenhar(); } else { alvo = n; mover(); } };
  const parar = () => { cancelAnimationFrame(laco); laco = 0; v = 0; alvo = null; };
  // O começo de produto mais perto de um ponto, para a seta sempre parar alinhada
  const encaixe = (n) => { const base = Math.floor(n / total) * total, r = n - base; let melhor = 0, dist = Infinity; for (const c of [...medidas.map((m) => m.ini), total]) if (Math.abs(c - r) < dist) { dist = Math.abs(c - r); melhor = c; } return base + melhor; };
  const passo = (d) => { const de = (alvo ?? x) + recuo; let n = encaixe(de + d * largura * .6); if (Math.abs(n - de) < 20) n = encaixe(de + d * largura * .95); irPara(n - recuo); };

  vitrine.addEventListener('pointerdown', (e) => { if (e.button || !e.isPrimary || e.target.closest('.setas')) return; parar(); arrastou = false; toque = { id: e.pointerId, x0: e.clientX, y0: e.clientY, de: x, ux: e.clientX, ut: e.timeStamp, solto: false }; });
  vitrine.addEventListener('pointermove', (e) => {
    if (!toque || e.pointerId !== toque.id) return; const dx = e.clientX - toque.x0;
    if (!toque.solto) { if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - toque.y0)) return; toque.solto = arrastou = true; toque.x0 = e.clientX; vitrine.setPointerCapture(e.pointerId); vitrine.classList.add('arrasta'); toque.ux = e.clientX; toque.ut = e.timeStamp; return; }
    const dt = Math.max(e.timeStamp - toque.ut, 1) / 1000; v = v * .35 + (toque.ux - e.clientX) / dt * .65; toque.ux = e.clientX; toque.ut = e.timeStamp; x = toque.de - (e.clientX - toque.x0); if (!laco) laco = requestAnimationFrame(() => { laco = 0; desenhar(); });
  });
  const soltar = (e) => { if (!toque || e.pointerId !== toque.id) return; const t = toque; toque = null; if (!t.solto) return; vitrine.classList.remove('arrasta'); cancelAnimationFrame(laco); laco = 0; v = calmo || e.timeStamp - t.ut > 90 ? 0 : Math.max(-3200, Math.min(3200, v)); desenhar(); if (!recuo) irPara(encaixe(x + v * .36)); else if (v) mover(); }; // no celular, para sempre com um produto inteiro na borda
  vitrine.addEventListener('pointerup', soltar); vitrine.addEventListener('pointercancel', soltar);
  vitrine.addEventListener('click', (e) => { if (arrastou) { arrastou = false; e.preventDefault(); e.stopPropagation(); } }, true); // arrastar não abre produto
  vitrine.addEventListener('dragstart', (e) => e.preventDefault());
  vitrine.addEventListener('wheel', (e) => { const d = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX; if (!d || (!e.shiftKey && Math.abs(e.deltaX) <= Math.abs(e.deltaY))) return; e.preventDefault(); parar(); x += d * (e.deltaMode ? 30 : 1); desenhar(); }, { passive: false });
  vitrine.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); passo(d); } });
  // Quem navega pelo teclado sempre vê o produto em foco
  lista.addEventListener('focusin', (e) => { if (!e.target.matches(':focus-visible')) return; const m = medidas[itens.indexOf(e.target.closest('li'))]; let ini = m.ini - volta(x); if (ini < -m.w) ini += total; const falta = ini < recuo ? ini - recuo : ini + m.w > largura - recuo ? ini + m.w - largura + recuo : 0; if (falta) irPara(x + falta); });
  setas.forEach((b) => b.addEventListener('click', () => passo(Number(b.dataset.passo))));
  vitrine.classList.add('viva'); medir(); new ResizeObserver(medir).observe(lista); new ResizeObserver(medir).observe(vitrine);
}
