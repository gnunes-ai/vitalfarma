// Monta a publicação no formato da Vercel (Build Output API, versão 3): node scripts/vercel.mjs [pasta]
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const raiz = join(import.meta.dirname, '..'), saida = resolve(process.argv[2] ?? join(raiz, '.vercel', 'output')), servidor = join(saida, 'functions', 'site.func');
rmSync(saida, { recursive: true, force: true });
mkdirSync(servidor, { recursive: true });
// Imagens, estilos e fontes saem direto da rede da Vercel. As páginas são montadas pelo servidor.
for (const p of ['css', 'fonts', 'img', 'js']) cpSync(join(raiz, 'public', p), join(saida, 'static', p), { recursive: true });
for (const p of ['src', 'partes', 'public']) cpSync(join(raiz, p), join(servidor, p), { recursive: true });
// A única biblioteca do projeto, usada só na nuvem para falar com o banco (instale antes com npm ci)
cpSync(join(raiz, 'node_modules', '@neondatabase', 'serverless'), join(servidor, 'node_modules', '@neondatabase', 'serverless'), { recursive: true });
const gravar = (f, v) => writeFileSync(f, JSON.stringify(v, null, 2));
gravar(join(servidor, 'package.json'), { type: 'module' });
gravar(join(servidor, '.vc-config.json'), { runtime: 'nodejs24.x', handler: 'src/vercel.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, supportsResponseStreaming: true, maxDuration: 300, regions: ['gru1'] });
const cabecalhos = { 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer', 'Strict-Transport-Security': 'max-age=31536000' };
gravar(join(saida, 'config.json'), {
  version: 3,
  routes: [
    { src: '/(css|js)/.*', headers: cabecalhos, continue: true },
    { src: '/(fonts|img)/.*', headers: { ...cabecalhos, 'Cache-Control': 'public, max-age=604800' }, continue: true },
    { handle: 'filesystem' },
    { src: '/.*', dest: '/site' }
  ]
});
console.log(`Publicação montada em ${saida}`);
