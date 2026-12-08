# Kortakí

App de agendamento para barbearias, salões de beleza e manicures/pedicures.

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
| `npm run db:seed`    | Cria (ou recria) a barbearia de demonstração |
| `npm test`           | Roda os testes da API (usa o banco `kortaki_test`, separado) |

## Demonstração

`npm run db:seed` cria a **Barbearia Pinheiro** (`/barbearia-demo`) com serviços, equipe e
agendamentos em volta de hoje. Rodar de novo apaga e recria só as contas demo.

| Conta   | Email                  | Senha      |
| ------- | ---------------------- | ---------- |
| Dono    | `dono@kortaki.demo`    | `demo1234` |
| Cliente | `cliente@kortaki.demo` | `demo1234` |

Na tela de login também há os botões **Entrar como dono (demo)** e **Entrar como cliente (demo)**.

## Colocar no ar

Passo a passo em [docs/DEPLOY.md](docs/DEPLOY.md): front na Vercel, API no Render,
banco no Neon e imagens no Cloudinary.
