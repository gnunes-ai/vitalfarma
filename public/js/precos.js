// Contas de desconto. O servidor e o navegador usam este mesmo arquivo, então o cliente vê exatamente o que será cobrado.
const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const reais = (c) => moeda.format(c / 100);

// Tipos: leve (leve 3, pague 2), pacote (leve 3 por R$ 25), porcento (10%, talvez a partir de N) e preco (de/por)
export function totalDe(preco, qtd, d) {
  const cheio = preco * qtd; let t = cheio;
  if (d?.tipo === 'leve') t = preco * (qtd - Math.floor(qtd / d.leve) * (d.leve - d.pague));
  if (d?.tipo === 'pacote') t = Math.floor(qtd / d.leve) * d.valor + (qtd % d.leve) * preco;
  if (d?.tipo === 'porcento' && qtd >= d.minimo) t = Math.round(preco * (100 - d.porcento) / 100) * qtd;
  if (d?.tipo === 'preco') t = d.valor * qtd;
  return Math.max(0, Math.min(cheio, t)); // desconto nunca deixa mais caro
}
export const economia = (preco, qtd, d) => preco * qtd - totalDe(preco, qtd, d);
export const valorLinha = (i) => i.preco * i.qtd - (i.desconto ?? 0); // item já gravado no pedido

// Preço por medida, para comparar tamanhos: "500 ml" vira "por 100 ml" e "20 comprimidos" vira "por comprimido"
const UM = { unidades: 'unidade', comprimidos: 'comprimido', cápsulas: 'cápsula', drágeas: 'drágea', pastilhas: 'pastilha', flaconetes: 'flaconete', fraldas: 'fralda', sachês: 'sachê', lenços: 'lenço' };
export function porMedida(preco, detalhe) {
  const s = String(detalhe ?? '').toLowerCase(), n = /(\d+)\s+([a-zà-ú]+)/.exec(s);
  if (n && UM[n[2]]) return Number(n[1]) > 1 ? `${reais(Math.round(preco / Number(n[1])))} por ${UM[n[2]]}` : null;
  const m = /(\d+(?:,\d+)?)\s*(ml|l|g|kg)\b/.exec(s); if (!m) return null;
  const total = Number(m[1].replace(',', '.')) * (m[2] === 'l' || m[2] === 'kg' ? 1000 : 1), u = m[2] === 'l' || m[2] === 'ml' ? 'ml' : 'g', base = total < 100 ? 10 : 100;
  return total === base ? null : `${reais(Math.round(preco * base / total))} por ${base} ${u}`;
}

// Quantas unidades é preciso levar para o desconto valer
export const minimoDe = (d) => (d.tipo === 'porcento' ? d.minimo : d.tipo === 'preco' ? 1 : d.leve);
export const naUnidade = (d) => Boolean(d) && minimoDe(d) === 1;
export const cadaSai = (preco, d) => Math.round(totalDe(preco, minimoDe(d), d) / minimoDe(d));

export function rotulo(d) {
  return { leve: () => `Leve ${d.leve}, pague ${d.pague}`, pacote: () => `Leve ${d.leve} por ${reais(d.valor)}`, porcento: () => d.minimo > 1 ? `${d.porcento}% a partir de ${d.minimo}` : `${d.porcento}% de desconto`, preco: () => `Por ${reais(d.valor)}` }[d.tipo]();
}
// O que falta para ganhar (ou ganhar de novo). null quando não há nada a sugerir.
export function falta(d, qtd) {
  if (!d || naUnidade(d)) return null;
  const n = d.tipo === 'porcento' ? d.minimo - qtd : (d.leve - (qtd % d.leve)) % d.leve;
  if (n <= 0 || qtd + n > 50) return null;
  const mais = `Leve mais ${n}`, gratis = d.leve - d.pague;
  return { n, texto: d.tipo === 'leve' ? `${mais} e ${gratis === 1 ? '1 sai de graça' : `${gratis} saem de graça`}` : d.tipo === 'pacote' ? `${mais} e ${d.leve} saem por ${reais(d.valor)}` : `${mais} e ganhe ${d.porcento}%` };
}
