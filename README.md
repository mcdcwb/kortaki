# Kortakí

App de agendamento para barbearias, cabeleireiros, salões de beleza e manicures/pedicures, com busca
de estabelecimentos por lista e por mapa.

## Estrutura

```
apps/
  web/   → front-end (React + Vite + TypeScript + Tailwind)
  api/   → back-end (Express + TypeScript + Prisma)
docker-compose.yml → PostgreSQL local
```

## Pré-requisitos

- Node.js 24 (npm 12)
- Docker Desktop

## Como rodar

```bash
# 1. Instalar dependências (na raiz)
npm install

# 2. Variáveis de ambiente da API
cp apps/api/.env.example apps/api/.env
#    e troque o JWT_SECRET por um valor aleatório:
#    node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"

# 3. Subir o PostgreSQL
npm run db:up

# 4. Criar as tabelas (primeira vez: informe um nome, ex. "init")
npm run db:migrate

# 5. Rodar a API (http://localhost:3333) e o web (http://localhost:5173)
npm run dev:api
npm run dev:web
```

## Scripts úteis

| Comando              | O que faz                                  |
| -------------------- | ------------------------------------------ |
| `npm run db:up`      | Sobe o PostgreSQL no Docker                |
| `npm run db:down`    | Para o PostgreSQL (os dados são mantidos)  |
| `npm run db:migrate` | Aplica/cria migrations do Prisma           |
| `npm run db:studio`  | Abre o Prisma Studio para ver os dados     |
| `npm run db:seed`    | Cria (ou recria) a barbearia de demonstração e os estabelecimentos fictícios da busca |
| `npm run geocode:backfill` | Preenche a posição no mapa de quem ainda não tem (em produção: workflow "Preencher coordenadas") |
| `npm test`           | Roda os testes da API (usa o banco `kortaki_test`, separado) e do front |
| `npm run test:web`   | Roda só os testes do front (não precisa do banco) |

## Demonstração

`npm run db:seed` cria a **Barbearia Demonstrativa** (`/barbearia-demo`) com 5 serviços, equipe,
agendamentos em volta de hoje (alguns com dois serviços juntos, como corte + barba),
avaliações e 2 planos (o cliente demo assina o "Plano Corte e Barba").
Endereço e telefones são fictícios: na página da demo, ligar, WhatsApp e mapa só avisam isso.
Logo e capa são arquivos do próprio front (`apps/web/public/demo/`).
As assinaturas da demo não existem no Stripe (o seed não cria nada lá): cancelar uma delas só muda o banco.
Rodar de novo apaga e recria só a demo (`/barbearia-demo`, os fictícios e as contas `@kortaki.demo`).

O seed também cria **11 estabelecimentos fictícios** em bairros de Curitiba (barbearias, cabeleireiro,
salões e esmalterias, com preços e notas variados), para a busca ter o que mostrar na lista e no mapa.
Eles aparecem com a etiqueta "Demonstração" e ninguém agenda neles: a página avisa "Estabelecimento de
demonstração: agende na Barbearia Demonstrativa" e leva para a demo. Se um estabelecimento de verdade já
usa o link de um deles, o fictício não é criado.
O workflow **Recriar demo** (GitHub Actions) roda a cada 1 hora, e também dá para rodar na mão.
Nas contas demo, o botão **Restaurar demonstração** (Perfil do cliente e Ajustes do dono) faz o mesmo,
no máximo uma vez por minuto.

| Conta   | Email                  | Senha      |
| ------- | ---------------------- | ---------- |
| Dono    | `dono@kortaki.demo`    | `demo1234` |
| Cliente | `cliente@kortaki.demo` | `demo1234` |

Na tela de login também há os botões **Entrar como dono (demo)** e **Entrar como cliente (demo)**.
O cliente demo ganha um CPF válido gerado pelo pacote `cpf-cnpj-validator` (sem CPF não dá para agendar).
As contas demo não trocam email nem senha, para a demonstração não quebrar, e só agendam,
favoritam, avaliam e assinam planos na própria Barbearia Demonstrativa.

## Planos e pagamento (Stripe em modo teste)

Cada estabelecimento monta seus planos de assinatura (ex.: 4 cortes por mês por R$ 159,90)
em **Serviços → Planos**. O cliente assina pela página do estabelecimento, pagando com cartão
na página do próprio **Stripe** (Checkout), e a cobrança se repete todo mês. Ao agendar um
serviço incluído, o plano é usado sozinho ("Coberto pelo seu plano").

- **Modo teste:** nenhum dinheiro de verdade. A API recusa chaves de produção (`sk_live_`).
- **Quem decide se está pago é o Stripe**, pelo aviso que ele manda para a API
  (webhook em `/stripe/webhook`, com assinatura conferida), e não a tela de volta do pagamento.
- **Cada estabelecimento recebe na própria conta** ([Stripe Connect](https://docs.stripe.com/connect)).
  Em **Ajustes → Receber pagamentos**, o dono faz o cadastro na página do próprio Stripe e volta para o
  app. O card mostra *Não conectado*, *Cadastro pendente* ou *Ativo* (atualizado pelo webhook do Connect)
  e, ativo, leva ao painel do Stripe do estabelecimento (pagamentos e repasses). Sem conta ativa, os
  planos aparecem, mas sem "Assinar".
- **Cobrança de destino:** a assinatura fica na conta do Kortakí e cada cobrança vai para a conta do
  estabelecimento (`transfer_data.destination` + `on_behalf_of`), menos a taxa do Kortakí
  (`KORTAKI_FEE_PERCENT`, padrão 0). Nesse modelo **a taxa do Stripe (e as contestações) ficam com o
  Kortakí**: em produção, `KORTAKI_FEE_PERCENT` precisa cobrir a taxa do Stripe.
- **Um produto e um preço por plano** no Stripe, criados no primeiro checkout e reaproveitados. Mudou o
  valor: preço novo para quem assinar depois (o antigo é arquivado) e quem já assina continua pagando o
  de antes.
- **Demonstração:** o dono demo vê o card, mas não conecta. Os planos da Barbearia Demonstrativa caem numa
  conta conectada de teste (`STRIPE_DEMO_ACCOUNT_ID`), para qualquer visitante testar o pagamento.
- Plano detalhado (por que cobrança de destino, Brasil, Pix, webhooks): [docs/plano-connect.md](docs/plano-connect.md).

### Testar no computador

1. Crie uma conta em [dashboard.stripe.com/register](https://dashboard.stripe.com/register)
   (para o modo teste não precisa ativar a conta nem informar banco).
2. Em **Developers → API keys**, copie a **Secret key** (`sk_test_...`) para
   `STRIPE_SECRET_KEY` no `apps/api/.env`.
3. Instale o [Stripe CLI](https://docs.stripe.com/stripe-cli), rode `stripe login` e depois
   ```bash
   stripe listen --forward-to localhost:3333/stripe/webhook --forward-connect-to localhost:3333/stripe/connect-webhook
   ```
   Copie o `whsec_...` que aparece para `STRIPE_WEBHOOK_SECRET` **e** `STRIPE_CONNECT_WEBHOOK_SECRET` (no
   computador é o mesmo) e reinicie a API. Deixe o `stripe listen` aberto.
4. Para a demo aceitar assinaturas, crie a conta conectada de teste e coloque o `acct_...` em
   `STRIPE_DEMO_ACCOUNT_ID` (passo a passo em [docs/DEPLOY.md](docs/DEPLOY.md), passo 8).
   Para testar um estabelecimento seu: **Ajustes → Receber pagamentos → Conectar conta** e, no cadastro
   do Stripe, use os dados de teste que ele oferece.
5. Com uma conta de cliente sua (não a demo), assine um plano em `/barbearia-demo` com um cartão de teste:

| Cartão                | O que acontece                                  |
| --------------------- | ----------------------------------------------- |
| `4242 4242 4242 4242` | Pagamento aprovado                              |
| `4000 0000 0000 9995` | Recusado na hora (saldo insuficiente)           |
| `4000 0000 0000 0341` | Aceito como cartão, mas toda cobrança nele falha |

Use qualquer data futura, qualquer CVC e qualquer CEP.

**Simular a cobrança do mês falhando:** assine com o `4242`. No painel do Stripe, abra a
assinatura (Billing → Subscriptions), troque o cartão dela pelo `0341` e cobre de novo na hora
(por exemplo, atualizando a assinatura para reiniciar o ciclo de cobrança agora). A cobrança
falha, o Stripe avisa a API e o plano fica "Pagamento pendente" (não cobre novos agendamentos).
Em **Meus planos**, o botão **Pagar agora** abre a fatura do Stripe: pague com o `4242` e o
plano volta a valer.

## Busca

A aba **Buscar** (`/buscar`) é aberta para todos, sem login. Mostra os estabelecimentos em **lista** ou
no **mapa**, com busca por nome do lugar ou do serviço (sem ligar para acentos) e filtros de tipo,
distância, faixa de preço e ordem (mais perto, menor preço, melhor avaliação).

- **Localização:** a posição do celular; se a pessoa não permitir, um bairro ou CEP digitado; para quem
  está logado, também o CEP do endereço do Perfil. Sem localização, a lista vai por avaliação.
- **Privacidade:** a busca é um `POST` (`/public/search` e `/public/search/pins`), para a posição ir no
  corpo do pedido e nunca no endereço, que costuma aparecer em logs. A posição não é guardada no banco,
  no aparelho nem nos logs.
- **Melhor avaliação:** da maior nota para a menor (empate: mais avaliações primeiro; sem avaliação no fim).
  Quem tem só 1 a 3 avaliações é puxado para 4,0, para um 5,0 com 2 avaliações não ficar em primeiro.
  O card mostra a média de verdade.
- **Mapa:** cada pino tem uma etiqueta com o nome e a distância; tocar abre a página do estabelecimento.
  Quando as etiquetas não cabem (mapa afastado), ficam as dos mais perto e as outras aparecem ao aproximar.
- O plano e os detalhes de cada etapa estão em [docs/plano-busca.md](docs/plano-busca.md).

## Mapa e posição dos estabelecimentos

- **Mapa:** MapLibre GL JS com ruas do OpenStreetMap servidas pelo [OpenFreeMap](https://openfreemap.org)
  (estilo "positron" no tema claro e "dark" no escuro), com os créditos do OpenFreeMap e do OpenStreetMap.
  Não precisa de chave e permite uso comercial. Tudo fica em `apps/web/src/components/map/`, com uma
  interface própria (mostrar pontos, centralizar, tocar num ponto, pino arrastável): trocar de serviço
  de mapa (ex.: Google Maps) mexe só nessa pasta. O mapa só é baixado quando aparece na tela.
- **Atenção:** o OpenFreeMap público é mantido por doações e pode mudar (limites, disponibilidade).
  Se isso acontecer, as saídas são hospedar o próprio OpenFreeMap (é código aberto) ou trocar o
  componente de mapa por outro serviço.
- **Posição (latitude e longitude):** a API calcula a partir do endereço quando o dono salva, e só
  quando o endereço muda. Usa o Nominatim (OpenStreetMap) seguindo as regras de uso deles: no máximo
  1 pedido por segundo, o app identificado em cada pedido e resultados guardados na memória.
  Para um CEP, tenta antes a BrasilAPI (CEP v2). Nunca é feito no navegador. Se não achar, o dono
  marca no mapa em Ajustes, arrastando o pino.

## Colocar no ar

Passo a passo em [docs/DEPLOY.md](docs/DEPLOY.md): front na Vercel, API no Render,
banco no Neon e imagens no Cloudinary.
