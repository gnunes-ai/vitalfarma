// Item escrito à mão que é remédio com receita segue a mesma regra do catálogo.
// Isto só reconhece o óbvio: em qualquer item escrito, o balcão ainda responde se é remédio com receita.
import { distancia, simples } from '../public/js/busca.js';
const palavras = (t) => simples(t).split(/[^a-z0-9]+/).filter((x) => x.length > 4 && !/\d/.test(x));
const COMUNS = new Set(['cloridrato', 'potassica', 'sodica', 'comprimidos', 'generico', 'capsulas']);
export function eRemedioComReceita(escrito, produtos) {
  const alvo = produtos.filter((p) => p.receita).flatMap((p) => palavras(`${p.nome} ${p.ativo ?? ''}`)).filter((x) => !COMUNS.has(x));
  return palavras(escrito).some((w) => alvo.some((a) => a === w || (w.length > 6 && distancia(w, a) < 2)));
}
