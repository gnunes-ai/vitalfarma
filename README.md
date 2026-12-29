# Vital Farma: loja e painel de tele-entrega

Demonstração feita pela Vorcex. Não é o site oficial. No computador, precisa só do Node 24 ou mais novo. A única biblioteca (`npm ci`) serve para a publicação na Vercel e para os testes dela.

```
npm start        abre em http://localhost:4310
npm run demo     enche o painel com pedidos de exemplo (rode pouco antes de apresentar)
npm test         roda os testes
npm run test:tela -- loja     clica na loja em um navegador de verdade (ou: painel, entregador). Precisa da variável PLAYWRIGHT, explicada em tests/tela/pdf04.mjs
node tests/tela/celular.mjs chrome http://localhost:4310     mede a versão de celular em 8 tamanhos, com o site já no ar (usa a mesma variável)
npm run copia    faz e confere uma cópia de segurança em dados/copias (pode com o site ligado)
npm run senha -- dono   cria uma senha nova para quem esqueceu (só neste computador)
```

## Endereços
- `/` loja, `/produtos`, `/finalizar`, `/pedidos` (pedidos deste aparelho)
- `/pedido/<código secreto>` acompanhamento do cliente
- `/painel` balcão, com usuário e senha. As contas iniciais (`dono`, `balcao` e, só na demonstração, `farmaceutico` e `entregador`) têm a senha no `.env`. Na demonstração local, a tela de entrada tem um botão para cada uma.
- `/entregas` tela de quem tem conta de entregador. A entrada é a mesma do painel, e cada conta cai na tela certa.
- `/entrega/<código secreto>` uma entrega só, para motoboy avulso sem conta. O link sai da ficha do pedido.

## Quem pode o quê
| | Funcionário | Dono |
|---|---|---|
| Atender, lançar por telefone, imprimir | sim | sim |
| Marcar disponível ou em falta, pausar o site | sim | sim |
| Limpar a lista de encerrados, ver o histórico | sim | sim |
| Resumo de vendas | não | sim |
| Criar, editar e excluir produtos, preços e fotos | não | sim |
| Descontos, loja e entrega, contas da equipe | não | sim |
| Apagar dados de cliente e excluir pedidos | não | sim |

Conferir receita não depende do cargo: só a conta com **CRF verificado pelo dono** em Equipe pode conferir, deixar pendente ou recusar. Nem o dono consegue sem CRF. O sistema não consulta o conselho.

O servidor confere a permissão em cada pedido. Esconder o botão é só conforto. Tudo que muda o site fica anotado em Equipe, com nome e hora.

## Descontos
Quatro tipos: leve 3 e pague 2, leve 2 por R$ 39,90, porcentagem (com ou sem quantidade mínima) e preço promocional. A conta fica em `public/js/precos.js` e é a mesma na loja e no servidor. Produto com receita não aceita desconto.

## Como o pedido anda
1. O cliente pede. O preço vem sempre do servidor. Cada envio leva uma chave: tocar duas vezes ou repetir depois de uma queda devolve o mesmo pedido.
2. Se nada mudou, o balcão aceita em um clique e o pedido vai para a separação.
3. Item em falta, preço novo ou taxa: vai para **Cliente precisa aprovar** até ele aceitar o novo total pelo link. A aprovação vale para aquela versão exata do pedido.
4. Remédio com receita só passa depois que a conta do farmacêutico confere. Cada item escrito à mão exige a própria resposta: pede receita ou não. Bairro fora da lista exige decidir a taxa, e o cliente aprova o total.
5. O entregador marca saída e entrega pelo celular. Se não deu para entregar, escolhe o motivo e o pedido volta para Separando. O cliente vê na hora.
6. O link mostra só o andamento. Itens, valores e aprovação aparecem no aparelho que fez o pedido ou depois do final do telefone (5 tentativas a cada 15 minutos, até 7 dias depois do fim). O painel pode trocar o link.

## A aba Pedidos
- Cinco etapas clicáveis, cada uma com a quantidade: **Novos** → **Separando** → **A caminho** (entrega) ou **Retirada** (loja) → **Concluídos**. O pedido muda de etapa sozinho quando a equipe toca no botão, e a tela vai junto.
- Em Novos, quem depende do cliente aprovar fica no grupo **Esperando o cliente**. Em cada etapa, quem espera há mais tempo ou vence antes vem primeiro.
- A busca procura em todas as etapas e diz em qual o pedido está. Ao concluir ou cancelar, nenhum outro pedido abre sozinho.
- O pedido abre ao lado da fila a partir de 1000 px de largura e por cima dela em telas menores. No topo, uma frase diz o que fazer agora. No rodapé fica só o botão desse passo.
- Voltar etapa, links do cliente, cancelar, apagar e histórico ficam em **Mais opções e histórico**.
- A marcação dos itens na separação é um apoio de quem está separando: fica só naquele aparelho e não impede avançar.
- Faltou produto na separação: **Faltou algo ou mudou o preço** reabre os preços, e o cliente aprova o novo total.
- Se duas pessoas mexem no mesmo pedido, a segunda vê o que mudou, quem mudou e quando, e só age depois de ler. Nada é sobrescrito.

## Busca
Dose, tamanho, quantidade e forma são lidos por `public/js/medidas.js` e nunca aproximados. Só o nome aceita erro de digitação. O termo fica na aba e não vai ao servidor.

## Apagar ou excluir
Apagar os dados do cliente mantém o valor nas contas. Excluir tira a venda do relatório e pede motivo. Os dois ficam no registro.

## Botões
As reações de passar o mouse e apertar ficam em `public/css/botoes.css` e `public/js/toque.js`. Botão novo: acrescente o seletor às duas listas `:is(...)` e defina `--gota`.

## Pedir de novo
Em Meus pedidos, um toque copia o pedido antigo para a finalização já preenchida, com os preços do dia. Item em falta fica de fora com aviso, e item que saiu do site vira pedido escrito. Tudo pode ser mudado antes do envio, e receita é conferida outra vez. Telefone e endereço completos só são copiados no aparelho que fez o pedido. Depois do prazo de retenção (90 dias), o pedido some e não pode mais ser copiado.

## Onde mudar
- Bairros com entrega e taxa, horário e aviso do topo (com datas): painel, em Loja e entrega. Lista de bairros vazia quer dizer “o balcão confirma”.
- Dados da farmácia: `src/loja.mjs`. O que está `null` não aparece no site. Ao preencher, razão social, CNPJ, farmacêutico, licença e AFE entram sozinhos no rodapé.
- Foto nova em `public/img/p/` precisa de uma versão menor, de mesmo nome, em `public/img/p/320/`. Foto enviada pelo painel não precisa. Produtos, preços, fotos e descontos: pelo painel, na conta do dono. `src/produtos.mjs` só serve para a primeira carga.
- Textos da página inicial: `public/index.html`. Cabeçalho e rodapé: `partes/`.

## Cópia de segurança
```
npm run copia                                       copia e confere
npm run copia -- conferir dados/copias/ARQUIVO.db   confere uma cópia
npm run copia -- restaurar dados/copias/ARQUIVO.db  volta a cópia, com o site desligado
```
- O banco em uso é guardado antes de restaurar. As cópias têm dados de clientes: guarde em lugar protegido. As vencidas saem na cópia seguinte, no prazo de `DIAS_RETENCAO`.
- Restaurar traz de volta dados apagados depois daquela cópia. Se um cliente pediu para apagar nesse intervalo, apague de novo.
- Antes de publicar: agendar a cópia diária na hospedagem e guardar uma fora do servidor.

## Demonstração na Vercel
- `vercel.json` chama `scripts/vercel.mjs`, que monta a publicação. Páginas e dados saem de `src/vercel.mjs`; imagens, estilos e fontes saem direto da rede da Vercel.
- **Um banco para todas as máquinas.** A Vercel liga várias máquinas e não guarda arquivos. Por isso os dados ficam em um Postgres do Neon (`DATABASE_URL`, criada pela aba Storage do projeto). Cada máquina trabalha em uma cópia na memória e só responde depois de gravar na fila comum. Se duas gravam juntas, a segunda desfaz e repete com o dado novo (`src/sincronia.mjs`, `src/guarda.mjs`, `src/nuvem.mjs`).
- **Sem `DATABASE_URL`**, a loja abre só para ver: pedidos pausados e painel trancado. `PROPOSTA=nao` é recusado.
- Mudança feita em uma máquina chega à tela aberta em outra em até uns 3 segundos. Na loja, preço e disponibilidade se acertam ao abrir ou recarregar a página.
- Na demonstração, os pedidos de exemplo (telefone 5190000…) são renovados quando uma máquina liga depois de 6 horas. Os outros pedidos ficam. Ao mudar para `PROPOSTA=nao`, use um banco novo.
- Ligue o banco só ao ambiente Production, para uma prévia nunca mexer nos pedidos do endereço principal.
- Painel aberto o dia inteiro mantém máquina e banco ligados e gasta a cota dos planos grátis. Para uso diário da farmácia, conte com planos pagos.
- Variáveis do projeto: `SENHA_DONO`, `SENHA_EQUIPE`, `SENHA_FARMACEUTICO` e `SENHA_ENTREGADOR` (12 caracteres ou mais). Envie só o resumo delas, nunca a senha: `node scripts/resumos.mjs .env.vercel saida.env` prepara o arquivo, e quem lê a saída não consegue entrar com ela. As senhas verdadeiras ficam em `.env.vercel`, fora do git. Sem elas, a loja abre e o painel fica trancado. `MOSTRAR_SENHA=sim` põe as contas na tela de entrada para qualquer pessoa com o link.
- A finalização avisa que o pedido não chega à farmácia, e o Google não indexa.

## Antes de publicar para uso real
- Trocar preços fictícios e fotos de embalagem por material autorizado.
- Confirmar WhatsApp, horário, condições da entrega, razão social, CNPJ, farmacêutico responsável, licença sanitária e AFE.
- Completar registro na Anvisa e detentor de cada remédio (filtro “Dados a completar” em Produtos).
- Definir com o farmacêutico como a receita é apresentada e guardada.
- Revisar o texto de privacidade e as regras da venda de remédios pela internet (RDC 44/2009).
- Hospedar com HTTPS e disco persistente, `PROPOSTA=nao`, `PROXY_CONFIAVEL=sim` se houver proxy, senha própria e cópia de segurança de `dados/`.
- Trocar as duas senhas iniciais e criar uma conta para cada pessoa.
- Em um servidor próprio, o banco é um arquivo único (SQLite). Na Vercel, é o Postgres do Neon: antes do uso real, definir a cópia de segurança dele. `npm run copia` só copia o arquivo local.
