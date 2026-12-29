// Dados da farmácia em um lugar só. Itens null ainda dependem de confirmação do cliente (ver BRIEFING.md).
import { TELEFONE, TELEFONE_TEXTO } from '../public/js/contato.js';
export const loja = {
  nome: 'Vital Farma',
  whatsapp: '555132415000',
  telefone: TELEFONE,
  telefoneTexto: TELEFONE_TEXTO,
  endereco: 'Estrada Cristiano Kraemer, 71, Vila Nova, Porto Alegre',
  cep: '91750-060',
  instagram: 'https://www.instagram.com/vitalfarma.redevida/',
  facebook: 'https://www.facebook.com/Vitalfarma.poa/',
  rota: 'https://www.google.com/maps/dir/?api=1&destination=' +
    encodeURIComponent('Vital Farma, Estrada Cristiano Kraemer 71, Vila Nova, Porto Alegre'),
  // Mapa incorporado do Google: não usa chave nem tem custo
  mapa: 'https://www.google.com/maps?hl=pt-BR&z=16&output=embed&q=' +
    encodeURIComponent('Vital Farma, Estrada Cristiano Kraemer 71, Vila Nova, Porto Alegre'),
  // Dados que a RDC 44/2009 pede na página inicial. A farmácia precisa informar; nunca preencher por suposição.
  razaoSocial: null,
  cnpj: null,
  farmaceutico: null, // nome e CRF do responsável técnico
  licenca: null, // licença ou alvará sanitário
  afe: null // autorização de funcionamento da Anvisa
};
