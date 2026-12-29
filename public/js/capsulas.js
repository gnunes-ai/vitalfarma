// Pílulas 3D da abertura, desenhadas na hora pela placa de vídeo (WebGL puro, sem biblioteca).
// Cada quadro é calculado, então o giro é contínuo. Uma unidade da cena é um pixel da tela.
import { $, el } from './util.js';

const LENTE = 1000; // distância da câmera até o plano da página: quanto menor, mais forte a perspectiva
// tipo, x, y na faixa livre acima dos produtos (0 a 1), tamanho, profundidade (perto é positivo), inclinação
// No computador, x é a fração do vão ao lado do título: positivo no lado esquerdo, negativo no direito. Assim nenhuma encosta no texto.
// Poucas peças e sempre nas bordas: seis ou sete, em volta do texto. Nenhuma passa por cima dele nem dos botões; as que não couberem ficam de fora.
const LARGO = [['capsula', .44, .36, 1.12, 120, .6], ['gel', -.4, .25, 1, 60, -.46], ['comprimido', .82, .8, .8, -120, .7], ['capsula', -.56, .74, .92, 0, -.62], ['comprimido', .84, .13, .64, -160, -.5], ['gel', .3, .64, .74, -60, .5], ['comprimido', -.84, .5, .66, -180, .4]];
const ESTREITO = [['capsula', .17, .15, 1.12, 60, .5], ['gel', .85, .18, 1, 30, -.42], ['comprimido', .16, .84, .9, 0, .7], ['capsula', .83, .86, 1.04, 30, -.55], ['comprimido', .54, .085, .7, -120, -.5], ['gel', .49, .93, .78, -80, .5]];
const MEDIO = [['capsula', .13, .15, 1.3, 60, .5], ['gel', .87, .19, 1.2, 30, -.42], ['comprimido', .14, .86, 1, 0, .7], ['capsula', .85, .87, 1.15, 30, -.55], ['comprimido', .5, .1, .8, -120, -.5], ['gel', .5, .92, .86, -80, .5]];
const lista = (largo, W) => (largo ? LARGO : W > 720 ? MEDIO : ESTREITO);
const posicao = (largo, x, W, vao) => (largo ? (x > 0 ? x * vao : W + x * vao) : x * W);

const VERTICE = `attribute vec3 p; attribute vec3 n; attribute vec3 c; uniform mat3 giro; uniform vec3 lugar; uniform float t; uniform vec2 meio; uniform vec2 olho; varying vec3 N; varying vec3 V; varying vec3 C; varying vec3 L;
// Cada peça é projetada a partir do próprio centro: perto da borda da tela ela não estica para o lado
void main() { vec3 q = giro * p * t; vec3 w = q + lugar; float d = (${LENTE}. - w.z) / ${LENTE}.; vec2 s = olho + (lugar.xy - olho) * ${LENTE}. / (${LENTE}. - lugar.z) + q.xy / d; gl_Position = vec4(s / meio * d, -w.z / 1600. * d, d); N = giro * n; V = vec3(-q.xy, ${LENTE}. - w.z); C = c; L = p; }`;
// Luz de estúdio: uma janela grande no alto à esquerda, uma faixa à direita e o rosa da página por baixo
const PIXEL = `precision highp float; varying vec3 N; varying vec3 V; varying vec3 C; varying vec3 L; uniform float gel; uniform float fosco; uniform float longe;
float janela(vec3 r, vec3 d, vec2 q, float b) { vec3 u = normalize(cross(vec3(0., 1., 0.), d)); vec3 v = cross(d, u); float k = dot(r, d); if (k <= 0.) return 0.; vec2 a = abs(vec2(dot(r, u), dot(r, v)) / k); return (1. - smoothstep(q.x - b, q.x + b, a.x)) * (1. - smoothstep(q.y - b, q.y + b, a.y)); }
void main() { vec3 n = normalize(N), v = normalize(V); float nv = max(dot(n, v), 0.); vec3 chave = normalize(vec3(-.5, .78, .62)), lado = normalize(vec3(.9, .12, .42)); vec3 r = reflect(-v, n);
  vec3 base = C; if (fosco > .5) { float s = 1. - smoothstep(.035, .075, abs(L.z)); base *= 1. - .3 * s * step(.2, abs(L.y)); }
  float luz = max(dot(n, chave) * .62 + .38, 0.); vec3 ceu = mix(vec3(.72, .52, .54), vec3(1.), smoothstep(-.9, .6, n.y));
  vec3 cor = base * (ceu * .64 + luz * luz * .66 + max(dot(n, lado), 0.) * .16);
  if (gel > .5) { float fundo = pow(max(dot(n, normalize(vec3(.35, -.7, .5))), 0.), 2.); cor = base * (.5 + .42 * luz) + vec3(1., .5, .06) * fundo * .62 + vec3(.5, .13, 0.) * pow(1. - nv, 2.) * .25; }
  float f = .04 + .96 * pow(1. - nv, 5.); float suave = mix(.05, .42, fosco); vec3 brilho = mix(vec3(.75, .5, .53), vec3(1.), smoothstep(-.3, .7, r.y)) * f * mix(.75, .2, fosco);
  brilho += janela(r, chave, vec2(.42, .26), suave) * mix(.85, .1, fosco) + janela(r, lado, vec2(.12, .7), suave) * mix(.42, .04, fosco);
  cor = pow(clamp(cor + brilho, 0., 1.), vec3(1. / 2.2)); cor = mix(cor, vec3(1., .925, .935), longe * .5);
  float a = smoothstep(0., .06 + longe * .5, nv); gl_FragColor = vec4(cor * a, a); }`;

// Gira um perfil [raio, altura] em volta do eixo. As normais vêm da inclinação do perfil.
function tornear(perfil, cor, saida, voltas = 56) {
  const nor = perfil.map((_, i) => { const a = perfil[Math.max(0, i - 1)], b = perfil[Math.min(perfil.length - 1, i + 1)]; const x = a[1] - b[1], y = b[0] - a[0], m = Math.hypot(x, y) || 1; return [x / m, y / m]; });
  const ponto = (i, j) => { const g = j / voltas * Math.PI * 2, s = Math.sin(g), k = Math.cos(g); saida.push(perfil[i][0] * s, perfil[i][1], perfil[i][0] * k, nor[i][0] * s, nor[i][1], nor[i][0] * k, ...cor); };
  for (let i = 0; i < perfil.length - 1; i++) for (let j = 0; j < voltas; j++) { ponto(i, j); ponto(i + 1, j); ponto(i + 1, j + 1); ponto(i, j); ponto(i + 1, j + 1); ponto(i, j + 1); }
}
const arco = (de, ate, n, f) => Array.from({ length: n + 1 }, (_, i) => f(de + (ate - de) * i / n));
const Q = Math.PI / 2;
const FORMAS = {
  capsula: () => { const s = []; tornear([...arco(0, Q, 20, (a) => [Math.sin(a) * .5, .52 + Math.cos(a) * .5]), [.5, .3], [.5, .06], [.5, .0], [.492, -.02], [.44, -.024]], [.68, .008, .03], s); tornear([[.478, .02], [.478, -.1], [.478, -.3], ...arco(Q, Math.PI, 20, (a) => [Math.sin(a) * .478, -.54 + Math.cos(a) * .478])], [1., .97, .97], s); return s; },
  gel: () => { const s = []; tornear(arco(0, Math.PI, 40, (a) => [Math.sin(a) * .56, Math.cos(a) * .86]), [1., .36, .01], s); return s; },
  comprimido: () => { const s = []; tornear([[0, .27], [.3, .262], [.55, .235], ...arco(0, Q, 8, (a) => [.68 + Math.sin(a) * .1, .1 + Math.cos(a) * .1]), ...arco(Q, Math.PI, 8, (a) => [.68 + Math.sin(a) * .1, -.1 + Math.cos(a) * .1]), [.55, -.235], [.3, -.262], [0, -.27]], [.98, .42, .5], s); return s; }
};
// "plano" gira de frente para quem olha, "tombo" inclina para perto e para longe, "eixo" roda a peça nela mesma
function girar(plano, tombo, eixo) {
  const cz = Math.cos(plano), sz = Math.sin(plano), cx = Math.cos(tombo), sx = Math.sin(tombo), cy = Math.cos(eixo), sy = Math.sin(eixo);
  return [cz * cy - sz * sx * sy, sz * cy + cz * sx * sy, -cx * sy, -sz * cx, cz * cx, sx, cz * sy + sz * sx * cy, sz * sy - cz * sx * cy, cx * cy];
}

export function capsulas(calmo) {
  const caixa = $('#capsulas'), abertura = $('.abertura'), texto = $('.abertura-texto'), tela = el('canvas');
  const gl = tela.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' });
  if (!gl) return paradas(caixa, texto);
  caixa.append(tela);

  let U, malhas, W = 0, H = 0, faixa = 0, pecas = [], tempo = 0, antes = 0, laco = 0, visivel = true;
  let mx = 0, my = 0, ax = 0, ay = 0, rolagem = scrollY; // ponteiro e rolagem chegam amortecidos: nada dá tranco
  function preparar() {
    const parte = (tipo, texto) => { const s = gl.createShader(tipo); gl.shaderSource(s, texto); gl.compileShader(s); return s; };
    const prog = gl.createProgram(); gl.attachShader(prog, parte(gl.VERTEX_SHADER, VERTICE)); gl.attachShader(prog, parte(gl.FRAGMENT_SHADER, PIXEL)); ['p', 'n', 'c'].forEach((x, i) => gl.bindAttribLocation(prog, i, x)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog); U = Object.fromEntries(['giro', 'lugar', 't', 'meio', 'olho', 'gel', 'fosco', 'longe'].map((k) => [k, gl.getUniformLocation(prog, k)]));
    malhas = Object.fromEntries(Object.entries(FORMAS).map(([k, f]) => { const d = new Float32Array(f()), b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return [k, { b, n: d.length / 9 }]; }));
    [0, 1, 2].forEach((i) => gl.enableVertexAttribArray(i)); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0); return true;
  }
  const tituloEsquerda = () => Math.min(...['h1', 'p'].map((s) => $(s, abertura).getBoundingClientRect().left));
  function medir() {
    W = abertura.clientWidth; H = abertura.clientHeight; faixa = texto.offsetHeight; const dpr = Math.min(devicePixelRatio || 1, 2);
    tela.width = Math.round(W * dpr); tela.height = Math.round(H * dpr); gl.viewport(0, 0, tela.width, tela.height);
    const base = Math.min(Math.max(W * .029, Math.min(W * .082, 34)), 54, faixa * .1), acoes = $('.abertura-acoes'), livre = H - texto.offsetTop - acoes.offsetTop - acoes.offsetHeight, sobre = texto.offsetTop + $('h1', abertura).offsetTop; // offset ignora a animação de entrada
    const vao = tituloEsquerda(), largo = vao > 120; // só vão para os lados quando há espaço livre ao lado do título
    // Tela baixa: em cima, as peças encostam nas laterais do título; embaixo, ficam no meio da sobra e a do centro sai
    const lado = (x) => (x < .3 ? .11 : .9), baixa = !largo && sobre < base * 4.6;
    pecas = lista(largo, W).filter(([, x, y]) => largo || (y > .5 ? livre > base * (x > .3 && x < .7 ? 4.2 : 3) : x < .3 || x > .7 || sobre > base * 4)).map((p) => (largo ? p : p[2] > .5 ? [p[0], p[1], livre < base * 4.2 ? 1 - livre / 2 / faixa : p[2], ...p.slice(3)] : baixa ? [p[0], lado(p[1]), ...p.slice(2)] : p)).map(([tipo, x, y, t, z, g], i) => ({ tipo, z, g, i, t: base * t * (LENTE - z) / LENTE * (z > 0 ? 1.12 : 1), x: posicao(largo, x, W, vao) - W / 2, y: H / 2 - y * faixa })).sort((a, b) => a.z - b.z);
  }
  function desenhar() {
    const olhoX = ax * 70, olhoY = -ay * 46; gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniform2f(U.meio, W / 2, H / 2); gl.uniform2f(U.olho, olhoX, olhoY);
    for (const p of pecas) {
      const lado = p.i % 2 ? -1 : 1, perto = p.z / 420, d = (LENTE - p.z) / LENTE, f = p.i * 1.9;
      // Ao rolar, as de perto sobem mais rápido que a página e as de longe ficam para trás
      const x = p.x + Math.sin(tempo * .23 + f) * 7, y = p.y + Math.sin(tempo * .42 + f) * 8 + Math.sin(tempo * .19 + f * 2) * 5 + rolagem * (.2 + perto * .42);
      const m = malhas[p.tipo]; gl.bindBuffer(gl.ARRAY_BUFFER, m.b); [0, 1, 2].forEach((i) => gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12));
      // Cápsula e gel ficam em pé, só balançando: nem deitadas, nem de topo. O comprimido mostra a face.
      const tombo = (p.tipo === 'comprimido' ? 1.2 : .1) + Math.sin(tempo * .31 + f + rolagem * .006) * .42;
      gl.uniformMatrix3fv(U.giro, false, girar(p.g + Math.sin(tempo * .24 + f * 1.3 + rolagem * .005 * lado) * .3, tombo, p.g * 1.7 + (tempo * .16 + rolagem * .003) * lado));
      gl.uniform3f(U.lugar, x * d, y * d, p.z + Math.min(rolagem, 600) * .12); gl.uniform1f(U.t, p.t); gl.uniform1f(U.gel, p.tipo === 'gel' ? 1 : 0); gl.uniform1f(U.fosco, p.tipo === 'comprimido' ? 1 : 0); gl.uniform1f(U.longe, Math.max(0, -p.z / 520));
      gl.drawArrays(gl.TRIANGLES, 0, m.n);
    }
  }
  function quadro(agora) {
    const dt = Math.min((agora - (antes || agora)) / 1000, .05); antes = agora; tempo += dt; const k = 1 - Math.exp(-dt * 3.2), kr = 1 - Math.exp(-dt * 7);
    ax += (mx - ax) * k; ay += (my - ay) * k; rolagem += (scrollY - rolagem) * kr; desenhar(); laco = visivel ? requestAnimationFrame(quadro) : 0;
  }
  const ligar = () => { if (!calmo && visivel && !laco) { antes = 0; laco = requestAnimationFrame(quadro); } };
  if (!preparar()) { tela.remove(); return paradas(caixa, texto); }
  medir(); desenhar(); caixa.classList.add('prontas'); ligar();
  new ResizeObserver(() => { if (abertura.clientWidth !== W || abertura.clientHeight !== H || texto.offsetHeight !== faixa) { medir(); desenhar(); } }).observe(abertura);
  new IntersectionObserver(([e]) => { visivel = e.isIntersecting; ligar(); }).observe(abertura);
  const mirar = (e) => { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; };
  if (!calmo) { abertura.addEventListener('pointermove', mirar, { passive: true }); abertura.addEventListener('pointerdown', mirar, { passive: true }); } // no celular elas seguem o dedo
  tela.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(laco); laco = -1; });
  tela.addEventListener('webglcontextrestored', () => { laco = 0; if (preparar()) { medir(); desenhar(); ligar(); } });
}

// Sem placa de vídeo disponível: a foto de cada pílula flutua só com CSS
function paradas(caixa, texto) {
  const W = caixa.clientWidth, vao = $('.abertura h1').getBoundingClientRect().left, estreito = vao <= 120;
  caixa.append(...lista(!estreito, W).map(([tipo, x, y, t], i) => { const n = el('i'); Object.assign(n.style, { left: `${posicao(!estreito, x, W, vao)}px`, top: `${y * texto.offsetHeight}px`, backgroundImage: `url(/img/${tipo}.webp)`, backgroundPosition: `${i % 6 * 20}% ${i % 4 * 100 / 3}%`, animationDelay: `${-i * 1.7}s` }); n.style.setProperty('--t', `${t * (estreito ? 74 : 104)}px`); return n; }));
  caixa.classList.add('prontas');
}
