# Plano: Stripe Connect (modo teste)

Aprovado em 22/12/2026. Cada estabelecimento recebe na própria conta o dinheiro dos planos, e o
Kortakí pode ficar com uma taxa. Tudo em modo teste.

A conta Stripe do Kortakí é do **Brasil** (moeda padrão BRL), conferido pela API. Isso importa:
plataformas fora do Brasil não podem cobrar taxa de contas conectadas brasileiras.

## Modelo de cobrança: cobrança de destino

A assinatura fica na conta do Kortakí; cada cobrança vai para a conta do estabelecimento
(`transfer_data.destination`), em nome dele (`on_behalf_of`), e o Kortakí fica com
`application_fee_percent`.

| | Cobrança direta | **Cobrança de destino (escolhida)** |
|---|---|---|
| Cliente, produto e assinatura | Na conta de cada estabelecimento (o mesmo cliente vira vários) | Na conta do Kortakí: um cliente só no Stripe |
| Indicação do Stripe | Contas com painel completo | Contas com painel Express |
| Taxas do Stripe | Podem ser do estabelecimento | **Pagas pelo Kortakí** |
| Reembolsos e contestações | Saem do saldo do estabelecimento | Saem do saldo do Kortakí (pode reverter o repasse) |
| Painel do dono | Tudo, e ele mesmo gerencia as assinaturas | Express: pagamentos (com a taxa do Kortakí) e repasses |
| Webhooks | Pagamentos chegam como eventos das contas conectadas | Pagamentos continuam no webhook de sempre |

> **Em produção, o `KORTAKI_FEE_PERCENT` precisa cobrir a taxa do Stripe**: na cobrança de destino
> quem paga a taxa do Stripe (e as contestações) é o Kortakí. Com 0%, cada assinatura dá prejuízo.

Contas conectadas: API de contas v1 com `controller` equivalente ao Express (painel Express, Stripe
coleta os dados, taxas e perdas com a plataforma). A v2 é a sugestão nova do Stripe, mas os avisos
dela ("thin events") não passam pelo `stripe listen`, o que complica testar no computador.

O Stripe bloqueia o Accounts v1 em integrações novas: é preciso liberar em
`dashboard.stripe.com/settings/developers/api-policies` (na área restrita e na conta de produção).

> **Pendência antes de uso comercial: migrar para o Accounts v2.** O Stripe não recomenda mais o v1
> para integrações novas de Connect. A migração mexe na criação da conta (configurações `merchant` e
> `recipient`), no link de cadastro (`/v2/core/account_links`), no link do painel e no webhook
> (eventos `v2.core.account...`, que chegam "finos" e no destino da própria conta).

## 1. Conta do estabelecimento (Ajustes, card "Receber pagamentos")

- Banco: `establishments.stripe_account_id` (único) e `stripe_account_status` (`PENDING`/`ACTIVE`).
  Sem id = "Não conectado".
- Ativo = `charges_enabled` e capacidades `card_payments` e `transfers` ativas. Restringida depois:
  volta para "Cadastro pendente".
- API do dono (`/owner/payments-account`):
  - `GET`: estado (pendente: confere de novo no Stripe).
  - `POST /onboarding-link`: cria a conta na primeira vez (chave de idempotência) e devolve o link do
    cadastro do Stripe. Volta para `/painel/ajustes?stripe=voltou`; link expirado
    (`?stripe=expirou`) pede outro sozinho.
  - `POST /dashboard-link`: entrada no painel Express (só ativo).
- CPF e CNPJ não são enviados ao Stripe: o dono informa lá.
- Webhook `/stripe/connect-webhook` (segredo próprio): `account.updated` busca a conta no Stripe e
  grava o estado; `account.application.deauthorized` volta para "Não conectado".

## 2. Planos

- Só assina com conta Ativa: o checkout recusa (409). A página pública manda `canSubscribe` em cada
  plano; `paymentsEnabled` continua (falso sem conta ativa) para apps antigos.
  - Dono, na tela de Planos: "Conecte sua conta para vender planos", com link para Ajustes.
  - Cliente: plano sem botão, "Assinatura indisponível no momento".
- Um produto e um preço por plano (`plans.stripe_product_id`, `stripe_price_id`,
  `stripe_price_cents`), criados no primeiro checkout com chave de idempotência (editar plano nunca
  depende do Stripe; a demo nunca chama o Stripe para isso). Valor mudou: preço novo, o antigo é
  arquivado; quem já assina continua no antigo. Nome ou descrição mudaram: atualiza o produto.
- Troca de valor liberada em plano com assinantes (os serviços continuam bloqueados).
- `subscriptions.price_cents`: o valor que o cliente paga de verdade (lido do Stripe). "Meus planos"
  e a lista de assinantes mostram esse valor. Linhas antigas: preço atual do plano.
- Taxa: `KORTAKI_FEE_PERCENT` (0 a 100, até 2 casas, padrão 0; 0 não manda o campo). Fica fixa em
  cada assinatura ao ser criada.
- Pagamento: `invoice.paid` grava em `plan_payments` do estabelecimento da assinatura (valor cheio).

## 3. Assinaturas de teste antigas

Ficam funcionando até cancelarem: os avisos continuam chegando no webhook de sempre, então status,
usos, "Meus planos", Resumo e `plan_payments` seguem iguais. Só o dinheiro delas fica na conta do
Kortakí (sem repasse). Cancelar pelo painel do Stripe também é seguro.

## 4. Webhooks no painel do Stripe

- Destino de sempre (eventos da sua conta): sem mudança.
- Destino novo, **eventos das contas conectadas**, em
  `https://kortaki-api.onrender.com/stripe/connect-webhook`: `account.updated` e
  `account.application.deauthorized`. Render: `STRIPE_CONNECT_WEBHOOK_SECRET` (`whsec_...`).
  Sem ela, o estado só atualiza quando o dono volta ao app (aviso no log).

## 5. Demo

- O seed continua igual (assinaturas só no banco).
- O dono demo vê "Receber pagamentos" com "Na demonstração não dá para conectar uma conta"; a API
  recusa as rotas para contas demo.
- Visitantes continuam testando o checkout na demo: os pagamentos dela vão para uma conta conectada
  de teste, `STRIPE_DEMO_ACCOUNT_ID` (`acct_...`). Sem a variável, a demo fica sem "Assinar".
  Criada com `npm -w apps/api run stripe:demo-account` (passo a passo em DEPLOY.md, passo 8).

## 6. Brasil

- Plataforma e contas precisam estar no mesmo país (o Brasil não tem repasse entre países).
- Pessoa física: CPF ativo, um por conta. Empresa: CNPJ + CPF de representante que mora no Brasil.
  MEI/empresário individual sem CNPJ: deixa o CNPJ em branco. Documento não muda depois. Conta
  bancária em reais, no Brasil, no mesmo CPF/CNPJ. Desde 2026, informações financeiras pedidas pelo
  Banco Central. No modo teste, dados de teste.
- Pix em assinatura só com Pix Automático (autorização no banco, 3 dias de aviso por cobrança, sem
  contestação pelo vendedor). Fica de fora: só cartão.

## Testes (Stripe simulado)

Cadastro e estado pelo webhook (pendente, ativo, restringido, desconectado; assinatura inválida
recusada), checkout bloqueado sem conta ativa, produto e preço reaproveitados, troca de valor com
preço novo, taxa aplicada (e sem taxa com 0), pagamento no estabelecimento certo, dono demo sem
conectar, demo usando a conta de teste.
