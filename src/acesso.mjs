// Prova de que o aparelho é de quem pediu. É uma assinatura do link com um segredo que só o servidor tem:
// não precisa ser guardada, e trocar o link do pedido invalida a anterior.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
export function criarAcesso(banco) {
  if (!banco.ajuste('segredo', '')) banco.ajustar('segredo', randomBytes(32).toString('base64url'));
  const segredo = banco.ajuste('segredo'), assinar = (texto) => createHmac('sha256', segredo).update(texto).digest('base64url'), igual = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
  // "dono" é o aparelho que fez o pedido. "visita" abriu pelo link e confirmou o final do telefone: vê os itens, mas não recebe telefone nem endereço completos.
  const criar = (token, tipo = 'dono') => (tipo === 'visita' ? `v.${assinar(`visita:${token}`)}` : assinar(token));
  return { criar, confere(token, dado) { const veio = typeof dado === 'string' ? dado : ''; return ['dono', 'visita'].find((tipo) => igual(criar(token, tipo), veio)) ?? false; } };
}
