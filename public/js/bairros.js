// Regra da entrega por bairro. A lista vem do painel; sem ela, quem responde é o balcão.
import { reais } from './precos.js';
export const chaveBairro = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/^bairro /, '').replace(/^vl /, 'vila ').replace(/^jd /, 'jardim ');
export const acharBairro = (lista, nome) => { const c = chaveBairro(nome); return c ? (lista ?? []).find((b) => chaveBairro(b.nome) === c) : undefined; };

// caso: sim (com taxa conhecida), confirmar (o balcão responde) ou fora (não está na lista)
export function situarBairro(lista, nome) {
  const b = acharBairro(lista, nome);
  if (b) return { caso: 'sim', taxa: b.taxa, texto: b.taxa ? `Entregamos em ${b.nome}. A taxa é ${reais(b.taxa)}.` : `Entregamos em ${b.nome}, sem taxa.` };
  if (lista?.length) return { caso: 'fora', taxa: null, texto: `${nome} não está na lista de entrega. Você pode retirar na loja, sem taxa, ou perguntar ao balcão.` };
  return { caso: 'confirmar', taxa: null, texto: `O balcão confirma se a entrega chega em ${nome} e qual é o valor. Se houver taxa, você vê e aprova antes de o pedido seguir.` };
}
