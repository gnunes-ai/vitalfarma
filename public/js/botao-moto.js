// O botão que entrega o pedido: a sacolinha cai na rua, a moto freia, guarda no baú e parte.
// Inspirado no Depot, de Code and Chill (21st.dev), redesenhado para a Vital Farma. O código é nosso.
import { $ } from './util.js';
import { montarMoto, pulo, entre, freia, arranca, macio, misto, mola, sobe, cai } from './moto.js';
const CHAO = 172, LUGAR = -36, GUARDADA = 2150, FIM = 3150;

export function botaoMoto(botao, voz) {
  const svg = $('.moto', botao), posar = montarMoto(svg); let t = 0, antes = 0, laco = 0, liberado = false, terminou = null, retirada = false, meia = 0, escala = 1;
  const medir = () => { escala = svg.clientWidth / 240; meia = botao.clientWidth / 2 / escala; };
  function desenhar() {
    // Tudo em unidades do desenho; zero é a moto parada, com o conjunto no centro do botão
    const fora = meia + 150, parada = -92, chega = misto(-fora - 180, 0, freia(entre(t, 180, 1080))), parte = arranca(entre(t, 2380, FIM)) * (fora + 130), x = chega + parte;
    const p = entre(t, 1400, 1960), queda = entre(t, 0, 330), chao = [LUGAR - x, misto(CHAO - 250, CHAO, cai(queda))];
    const noAr = p <= 0 ? { x: chao[0], y: chao[1] } : pulo(p, [LUGAR, CHAO], 26);
    svg.style.transform = `translate3d(${((parada + x) * escala).toFixed(2)}px,0,0)`;
    posar({ andou: x, inclina: mola(entre(t, 880, 1560), 5) - 5.5 * macio(entre(t, 2230, 2400)) * (1 - macio(entre(t, 2520, 2900))), desce: mola(entre(t, 1950, 2380), 7), abre: macio(entre(t, 1200, 1420)) - macio(entre(t, 1950, GUARDADA)), bolsa: noAr, amassa: p > 0 ? 0 : mola(entre(t, 330, 800), .26), corre: entre(t, 2450, 2700), farol: 1 });
    if (retirada) svg.classList.add('so-sacola');
  }
  function quadro(agora) {
    t += Math.min(agora - (antes || agora), 40); antes = agora; const limite = retirada ? 900 : liberado ? FIM : GUARDADA; if (t > limite) t = limite; desenhar();
    if ((liberado && t >= (retirada ? 900 : FIM))) { laco = 0; botao.dataset.fase = 'feito'; voz.textContent = 'Pedido feito. Abrindo o acompanhamento.'; setTimeout(() => terminou?.(), 850); return; }
    laco = requestAnimationFrame(quadro);
  }
  const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    sair(buscar) { retirada = buscar; svg.classList.remove('so-sacola'); t = 0; antes = 0; liberado = false; botao.dataset.fase = 'indo'; voz.textContent = 'Enviando seu pedido.'; if (calmo()) return; medir(); desenhar(); cancelAnimationFrame(laco); laco = requestAnimationFrame(quadro); },
    confirmar() { return new Promise((pronto) => { terminou = pronto; liberado = true; if (calmo()) { botao.dataset.fase = 'feito'; voz.textContent = 'Pedido feito. Abrindo o acompanhamento.'; setTimeout(pronto, 700); } }); },
    voltar() { cancelAnimationFrame(laco); laco = 0; delete botao.dataset.fase; voz.textContent = ''; }
  };
}
