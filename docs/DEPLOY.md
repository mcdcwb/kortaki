# Colocar o Kortakí no ar

Onde cada parte fica (todos com plano grátis):

| Parte | Serviço | Endereço (exemplo) |
|---|---|---|
| Front (o app) | Vercel | `https://kortaki.vercel.app` |
| API | Render | `https://kortaki-api.onrender.com` |
| Banco de dados | Neon | (só a API acessa) |
| Imagens (logo, capa) | Cloudinary | (links gerados pela API) |

Siga **na ordem**. Cada passo usa algo que o passo anterior gerou, então tenha um
bloco de notas aberto para ir colando os valores.

---

## 0. Subir o código para o GitHub

O Render, a Vercel e as GitHub Actions leem o código do repositório.
Faça o commit e o `git push` para a branch `main` antes de começar.

---

## 1. Neon (banco de dados)

1. Crie uma conta em https://neon.tech (dá para entrar com o GitHub).
2. **Create project**:
   - Nome: `kortaki`
   - Postgres: **17**
   - Região: **AWS US East (N. Virginia)**. É a mesma região da API no Render, então o banco responde mais rápido.
3. No painel do projeto, clique em **Connect**. Aparece o endereço do banco (connection string).
4. Copie **os dois** endereços:
   - Com **Connection pooling ligado**: o endereço tem `-pooler` no meio.
     → anote como **`DATABASE_URL`**
   - Com **Connection pooling desligado**: o mesmo endereço, sem `-pooler`.
     → anote como **`DIRECT_URL`**

> Por que dois? O app usa o endereço com pooler, que aguenta muitas conexões.
> As migrations (criar e alterar tabelas) só funcionam pelo endereço direto.

Não precisa criar tabelas: o Render faz isso sozinho no passo 3.

---

## 2. Cloudinary (imagens)

1. Crie uma conta em https://cloudinary.com.
2. No painel, abra **Settings → API Keys** (ou o botão **Go to API Keys**).
3. Copie o **API environment variable**. É uma linha assim:
   `CLOUDINARY_URL=cloudinary://123456789:abcDEF...@sua-nuvem`
4. Anote **só a parte depois do `=`** (começa em `cloudinary://`) como **`CLOUDINARY_URL`**.

As imagens vão ficar numa pasta chamada `kortaki` dentro do Cloudinary.

---

## 3. Render (API)

1. Crie uma conta em https://render.com e conecte seu GitHub.
2. Clique em **New → Blueprint** e escolha o repositório `kortaki`.
   O Render lê o arquivo [`render.yaml`](../render.yaml), que já tem tudo configurado:
   comandos de build e start, plano grátis, região e health check.
3. Ele vai pedir 4 valores:

   | Variável | O que colar |
   |---|---|
   | `DATABASE_URL` | O endereço do Neon **com** `-pooler` (passo 1) |
   | `DIRECT_URL` | O endereço do Neon **sem** `-pooler` (passo 1) |
   | `CLOUDINARY_URL` | O `cloudinary://...` (passo 2) |
   | `WEB_URL` | O endereço que o site **vai** ter na Vercel: `https://kortaki.vercel.app`. Se for diferente, você corrige no passo 5. |

   O `JWT_SECRET` é criado sozinho pelo Render, com um valor aleatório.
4. Clique em **Apply**. O primeiro deploy leva alguns minutos e já cria as tabelas no Neon.
5. Quando terminar, copie o endereço do serviço (algo como `https://kortaki-api.onrender.com`)
   → anote como **endereço da API**.
6. Confira: abra `<endereço da API>/health` no navegador. Tem que aparecer `{"status":"ok"}`.

> **Se o deploy falhar** com "Variáveis de ambiente inválidas", leia a mensagem:
> ela diz qual variável está faltando ou errada. A API se recusa a subir com a
> configuração incompleta de propósito.

---

## 4. Vercel (front)

1. Crie uma conta em https://vercel.com e conecte seu GitHub.
2. **Add New → Project** → importe o repositório `kortaki`.
3. Antes de clicar em Deploy:
   - **Root Directory**: clique em **Edit** e escolha **`apps/web`**
   - **Framework Preset**: Vite (detectado sozinho)
   - **Environment Variables**: adicione
     `VITE_API_URL` = o endereço da API do passo 3 (sem `/` no final)
4. Clique em **Deploy**.
5. Quando terminar, copie o endereço do site (ex.: `https://kortaki.vercel.app`).

O arquivo [`apps/web/vercel.json`](../apps/web/vercel.json) já faz qualquer endereço,
como `/barbearia-do-ze` ou `/painel`, abrir o app.

### Mapa

As ruas do mapa vêm do OpenFreeMap público: não precisa de chave nem de variável de ambiente.
Ele é mantido por doações e pode mudar. Se parar de servir, hospede o próprio OpenFreeMap ou
troque o componente de mapa (`apps/web/src/components/map/`).

> **Se a instalação falhar na Vercel**: em **Settings → Build and Deployment →
> Install Command**, coloque `cd ../.. && npm ci` e faça o deploy de novo.

---

## 5. Render de novo (liberar o site)

Se o endereço da Vercel ficou **diferente** do que você colocou em `WEB_URL` no passo 3:

1. No Render, abra o serviço `kortaki-api` → **Environment**.
2. Troque `WEB_URL` pelo endereço real do site.
3. Salve. O Render faz um novo deploy sozinho.

Sem isso, o site abre mas não consegue falar com a API (erro de CORS no console do navegador).

---

## 6. GitHub (demo automática)

A Action [`demo-seed.yml`](../.github/workflows/demo-seed.yml) recria a barbearia de
demonstração todo dia às 06:00 de Brasília. Ela precisa do endereço do banco:

1. No GitHub, abra o repositório → **Settings → Secrets and variables → Actions**.
2. **New repository secret**:
   - Name: `DATABASE_URL`
   - Secret: o endereço do Neon **com** `-pooler` (o mesmo do Render)
3. Rode a primeira vez na mão: aba **Actions** → **Recriar demo** → **Run workflow**.
4. Espere ficar verde, cerca de 1 minuto.

A outra Action, [`tests.yml`](../.github/workflows/tests.yml), roda sozinha a cada push
e não precisa de nenhuma configuração.

> O GitHub pausa as Actions agendadas de repositórios sem nenhum commit há 60 dias.
> Se a demo parar de atualizar, é só rodar na mão de novo (passo 3 acima).

---

## 7. Lembretes por notificação

Os clientes podem receber um lembrete 1 dia antes e 2 horas antes do horário.
Quem manda é o [cron-job.org](https://cron-job.org) (grátis): a cada 5 minutos ele chama a API, que
envia os lembretes pendentes (e isso também mantém o Render acordado). A Action
[`reminders.yml`](../.github/workflows/reminders.yml) faz a mesma chamada, mas só na mão: o agendamento
do GitHub atrasava (um lembrete das 7:30 chegou às 7:52), por isso não é mais ele que dispara.

1. **Crie as chaves de notificação** no seu computador, na pasta do projeto:
   ```bash
   npx -w apps/api web-push generate-vapid-keys
   ```
   Aparecem duas chaves, `Public Key` e `Private Key`.
   E uma senha para chamar os lembretes, o `CRON_SECRET` (pelo menos 20 caracteres):
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```
   Guarde os três valores num arquivo **fora** da pasta do projeto (nunca no git) e apague depois.
2. **No Render**, abra o serviço `kortaki-api` → **Environment** e adicione:
   - `VAPID_PUBLIC_KEY` = a Public Key
   - `VAPID_PRIVATE_KEY` = a Private Key
   - `CRON_SECRET` = a senha. O Blueprint (`render.yaml`) **já cria um `CRON_SECRET` sozinho**: se ele
     existir, troque o valor pela senha nova (ou copie o valor que está lá). O que importa é ser o
     mesmo do GitHub.
   - `VAPID_SUBJECT` (opcional): contato enviado com cada notificação, `mailto:seu@email` ou um site
     `https://...`. Sem ela, vai o endereço do repositório.

   Salve (**Save Changes**): o Render publica a API de novo com as variáveis novas.
3. **No GitHub**, em **Settings → Secrets and variables → Actions**, crie:
   - `API_URL` = o endereço da API (ex.: `https://kortaki-api.onrender.com`, sem `/` no final)
   - `CRON_SECRET` = o mesmo valor do Render

   (Servem para rodar a Action **Lembretes** na mão.)
4. **Na Vercel não precisa de nada**: o app pega a chave pública pela própria API (`GET /push/public-key`).
5. Quando o Render terminar de publicar, rode a primeira vez na mão: **Actions → Lembretes → Run
   workflow**. Tem que ficar verde e mostrar algo como
   `{"reminders":0,"notifications":0,"removedDevices":0}`.
   - `401 Senha inválida`: o `CRON_SECRET` do GitHub não é igual ao do Render.
   - `503 Lembretes desligados`: o Render ainda não tem o `CRON_SECRET` (ou não terminou de publicar).
6. **No cron-job.org**, crie a conta e clique em **Create cronjob**:
   - **Title**: `Kortakí lembretes`
   - **URL**: `https://kortaki-api.onrender.com/reminders/send` (o endereço da API + `/reminders/send`)
   - **Execution schedule**: **Every 5 minutes**
   - Aba **Advanced**:
     - **Request method**: `POST` (com GET a API responde 404)
     - **Headers** → **Add**: nome `Authorization`, valor `Bearer ` seguido do `CRON_SECRET`
       (a palavra `Bearer`, um espaço e a senha, sem aspas)
     - **Timeout** (se aparecer): o maior que der
   - Salve e use **Test run**: tem que voltar `200` com o mesmo `{"reminders":...}` do passo 5.
     `401` = cabeçalho errado (falta o `Bearer `, sobrou espaço ou o valor não é o do Render).
   - Se a API estava dormindo, a primeira chamada pode dar timeout: ela acorda o Render, e as
     próximas (a cada 5 minutos) já funcionam. Chamar de novo nunca manda o mesmo lembrete duas
     vezes: cada lembrete é marcado como enviado no banco antes de sair.
   - Em **Notifications**, ligue o aviso por email quando falhar várias vezes seguidas.
7. No app, entre como cliente → **Perfil → Lembretes**: a mensagem "Os lembretes estão indisponíveis no
   momento" some e dá para ativar (no iPhone, só com o app instalado na tela inicial). Ative, aceite as
   notificações e marque um horário para daqui a pouco mais de 2 horas: o lembrete chega quando faltarem
   2 horas (o cron-job.org chama a cada 5 minutos, então pode atrasar até uns 5 minutos).

> **Não troque as chaves VAPID depois de publicar**: os aparelhos já cadastrados param
> de receber, e cada cliente precisa desligar e ligar os lembretes de novo no Perfil.

> **Horas do Render:** chamar a API a cada 5 minutos deixa ela ligada quase o mês
> inteiro (~744 horas). O plano grátis dá 750 horas por mês **somadas entre todos os
> serviços grátis da sua conta**. Se você tiver outro serviço grátis no Render, as
> horas podem acabar antes do fim do mês.

---

## 8. Planos com pagamento (Stripe, modo teste)

Opcional: sem isso os planos aparecem, mas o botão "Assinar" fica desligado. Cada estabelecimento
recebe na própria conta, pelo **Stripe Connect** (detalhes em [plano-connect.md](plano-connect.md)).
A conta Stripe do Kortakí precisa ser do **Brasil** (fora do Brasil não dá para cobrar taxa de
estabelecimentos brasileiros).

1. Crie a conta em [dashboard.stripe.com/register](https://dashboard.stripe.com/register) e
   deixe ligado o **modo de teste** (botão "Test mode" no topo).
2. **Developers → API keys**: copie a **Secret key** (`sk_test_...`).
3. **Developers → Webhooks → Add destination** (eventos da **sua conta**):
   - Endereço: `https://kortaki-api.onrender.com/stripe/webhook`
   - Eventos: `checkout.session.completed`, `customer.subscription.created`,
     `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`,
     `invoice.payment_failed`
   - Depois de criar, copie o **Signing secret** (`whsec_...`).
4. **Ligue o Connect** (ainda no modo teste): menu **Connect** → começar, e responda o perfil da
   plataforma (marketplace/plataforma que recebe em nome de outros; contas com painel Express).
   Depois, **libere o Accounts v1** em
   [dashboard.stripe.com/settings/developers/api-policies](https://dashboard.stripe.com/settings/developers/api-policies):
   o Kortakí cria as contas conectadas pela API de contas v1, e o Stripe bloqueia isso em
   integrações novas ("Stripe no longer recommends Accounts v1 for new Connect integrations").
   **Faça isso na área restrita (teste) e também na conta de produção.**
5. **Developers → Webhooks → Add destination** de novo, agora com eventos das
   **contas conectadas** ("Connected accounts"):
   - Endereço: `https://kortaki-api.onrender.com/stripe/connect-webhook`
   - Eventos: `account.updated` e `account.application.deauthorized`
   - Copie o **Signing secret** deste destino (é outro `whsec_...`).
6. **No Render**, em **Environment**, adicione:
   - `STRIPE_SECRET_KEY` = a Secret key
   - `STRIPE_WEBHOOK_SECRET` = o `whsec_` do passo 3
   - `STRIPE_CONNECT_WEBHOOK_SECRET` = o `whsec_` do passo 5
   - `KORTAKI_FEE_PERCENT` = a taxa do Kortakí em % (ex.: `5`; o `render.yaml` começa com `0`).
     **Em produção ela precisa cobrir a taxa do Stripe**: na cobrança de destino quem paga a taxa do
     Stripe (e as contestações) é o Kortakí.
7. **Conta de teste da demo** (para visitantes testarem o pagamento na Barbearia Demonstrativa).
   No seu computador, com o `apps/api/.env` tendo a `STRIPE_SECRET_KEY` e o `STRIPE_WEBHOOK_SECRET`:
   ```bash
   npm -w apps/api run stripe:demo-account
   ```
   - Aparece `Conta criada: acct_...` e um link. Abra o link e preencha o cadastro do Stripe com os
     **dados de teste** que ele oferece (no modo teste há o botão de usar dados de teste; código de
     SMS `000000`). Ao terminar, ele volta para a página da demo.
   - Coloque o `acct_...` em `STRIPE_DEMO_ACCOUNT_ID` no `apps/api/.env` **e** no Render
     (**Environment**). Só a id da conta, nenhuma chave.
   - Rodar de novo com a variável preenchida mostra se a conta está **ativa** e dá um link novo para
     terminar o cadastro, se faltar algo. Só coloque no Render depois de aparecer "ativa".
8. Teste em `/barbearia-demo` → **Planos** → **Assinar** com o cartão `4242 4242 4242 4242`
   (qualquer data futura e CVC). Depois de pagar, **Perfil → Meus planos** mostra o plano.
   No Stripe, **Connect → Contas conectadas** → a conta da demo mostra o pagamento recebido.
9. Num estabelecimento seu: **Ajustes → Receber pagamentos → Conectar conta**, faça o cadastro com os
   dados de teste e volte. O card passa para **Ativo** (pode levar alguns segundos: quem avisa é o
   webhook do passo 5) e mostra **Ver pagamentos e repasses no Stripe**.

> Se a API estiver dormindo quando o aviso chegar, o Stripe tenta de novo sozinho
> (por até 3 dias). A tela "Confirmando seu pagamento..." espera até 90 segundos.

> **Assinaturas de teste de antes do Connect** continuam funcionando até serem canceladas
> (o dinheiro delas fica na conta do Kortakí, sem repasse). Cancelar pelo painel do Stripe também
> é seguro: o app recebe o aviso e atualiza.

---

## 9. Conferir se está tudo certo

Abra o endereço da Vercel e teste:

- [ ] A tela de login aparece. Na primeira vez, a faixa amarela **"Ligando o servidor..."**
      pode aparecer por até 1 minuto: é o Render acordando.
- [ ] **Entrar como dono (demo)** mostra a agenda de hoje cheia.
- [ ] Em **Ajustes → Dados do negócio**, trocar a logo funciona. A imagem aparece na
      pasta `kortaki` do Cloudinary.
- [ ] **Entrar como cliente (demo)** mostra os agendamentos.
- [ ] Abrir `/barbearia-demo` e agendar um horário funciona.
- [ ] **No celular:** abra o site no Chrome (Android) e use **Instalar app**, ou no
      Safari (iPhone) use **Compartilhar → Adicionar à Tela de Início**. O app abre
      com o ícone K e sem a barra do navegador.
- [ ] **Lembretes:** no app instalado, entre como cliente, vá em **Perfil** e ligue
      **Lembretes de agendamento**. Marque um horário para daqui a 2h30: cerca de
      30 minutos depois (até uns 5 minutos a mais) chega o lembrete "Daqui a pouco". Tocar nele abre os agendamentos.

---

## Depois que estiver no ar

- **Deploy automático:** cada `git push` na `main` atualiza o Render e a Vercel sozinhos.
  Se o push tiver migrations novas, o Render aplica no build.
- **O Render grátis dorme** depois de 15 minutos sem uso. O primeiro acesso depois
  disso demora cerca de 1 minuto, e por isso existe a faixa "Ligando o servidor".
- **Trocar o `JWT_SECRET`** desloga todo mundo. Só faça isso se ele vazar.
- **Limites dos planos grátis**: veja o painel de cada serviço. Para um portfólio, sobra.
- **Coordenadas dos estabelecimentos**: depois do deploy que trouxe a busca, rode uma vez
  **Actions → Preencher coordenadas → Run workflow**. Ele usa o mesmo secret `DATABASE_URL`.
  Só preenche quem ainda não tem posição, e pode rodar de novo sem problema.

## Variáveis de ambiente (resumo)

| Onde | Variável | Valor |
|---|---|---|
| Render | `NODE_ENV` | `production` (já vem no `render.yaml`) |
| Render | `JWT_SECRET` | gerado pelo Render |
| Render | `DATABASE_URL` | Neon, com `-pooler` |
| Render | `DIRECT_URL` | Neon, sem `-pooler` |
| Render | `CLOUDINARY_URL` | `cloudinary://...` |
| Render | `WEB_URL` | endereço da Vercel (mais de um: separe com vírgula) |
| Render | `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | chaves das notificações (passo 7) |
| Render | `VAPID_SUBJECT` | opcional: `mailto:...` ou `https://...` enviado com as notificações |
| Render | `CRON_SECRET` | senha dos lembretes (o `render.yaml` cria uma; tem que ser igual à do GitHub e à do cron-job.org) |
| Render | `STRIPE_SECRET_KEY` | `sk_test_...` do Stripe (passo 8) |
| Render | `STRIPE_WEBHOOK_SECRET` | `whsec_...` do webhook criado no Stripe (passo 8) |
| Render | `STRIPE_CONNECT_WEBHOOK_SECRET` | `whsec_...` do destino "contas conectadas" (passo 8) |
| Render | `STRIPE_DEMO_ACCOUNT_ID` | `acct_...` da conta de teste da demo (passo 8) |
| Render | `KORTAKI_FEE_PERCENT` | taxa do Kortakí em %; em produção precisa cobrir a taxa do Stripe |
| Render | `NOMINATIM_CONTACT` | opcional: email ou site de contato enviado ao Nominatim |
| Vercel | `VITE_API_URL` | endereço do Render (a chave pública dos lembretes vem da API, nada de VAPID aqui) |
| GitHub (secret) | `DATABASE_URL` | Neon, com `-pooler` |
| GitHub (secret) | `API_URL` | endereço do Render |
| GitHub (secret) | `CRON_SECRET` | o mesmo do Render |
| cron-job.org | cabeçalho `Authorization` | `Bearer ` + o `CRON_SECRET` do Render (passo 7) |
| GitHub (secret) | `NOMINATIM_CONTACT` | opcional, o mesmo do Render (workflow "Preencher coordenadas") |
