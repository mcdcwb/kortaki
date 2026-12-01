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

- Node.js 22+ (npm 12)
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
| `npm test`           | Roda os testes da API (usa o banco `kortaki_test`, separado) |
