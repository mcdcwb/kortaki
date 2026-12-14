# Kortakí

App de agendamento para barbearias, salões de beleza e manicures/pedicures.
Projeto de portfólio do Luan (GitHub: mcdcwb/kortaki).

## Regras para o Claude

- NUNCA adicionar "Co-Authored-By: Claude" nem qualquer menção ao Claude nos commits ou PRs.
- Explicar as coisas de forma simples e direta, sem jargão desnecessário.
- Fazer uma etapa por vez e, no final de cada uma, explicar o que foi feito e como testar.
- Mensagens de commit curtas e em português (ex: "cria cadastro de serviços").
- Antes de mudanças grandes, mostrar o plano e esperar aprovação.
- Código e rotas da API em inglês (ex: /auth/register/client, requireAuth).
  Endereços das telas do front e textos para o usuário em português (ex: /entrar, /painel).

## Stack

- Front: React + Vite + TypeScript + Tailwind CSS
- Back: Node.js + Express + TypeScript
- Banco: PostgreSQL rodando no Docker, acessado com Prisma
- Login: JWT
- O front é um PWA (app instalável pelo navegador), pensado primeiro para celular

## Estrutura de pastas

```
kortaki/
  apps/
    web/     -> front (React)
    api/     -> back (Express + Prisma)
  docker-compose.yml  -> banco PostgreSQL
  CLAUDE.md
  README.md
```

## Como o app funciona

- É um app só. Cada estabelecimento tem sua própria página pelo link:
  kortaki.com/nome-do-estabelecimento (campo slug no banco).
- Uma tela de login só. O tipo de usuário decide para onde ele vai:
  - CLIENTE -> área de agendamento
  - DONO -> painel do estabelecimento
- O dono cria a conta pelo botão "Cadastre seu negócio".
- O cliente chega pelo link que o dono compartilha.

## Regras de negócio

- O dono cadastra serviços com nome, preço e duração em minutos.
  A duração já inclui tudo (lavar cabelo, limpeza etc.).
- Os horários livres são calculados a partir da duração do serviço,
  do horário de funcionamento, dos intervalos e dos agendamentos já marcados
  de cada profissional.
- Um horário não pode ser marcado duas vezes para o mesmo profissional.

## Primeira versão (o que entra agora)

### Cliente (menu fixo embaixo: Início, Agendamentos, Perfil)
- Início: página do estabelecimento (capa, nome, endereço, horário, lista de serviços)
- Fluxo de agendar: serviço -> profissional (ou "qualquer um") -> data e horário -> confirmar
- Agendamentos: próximos (com cancelar) e histórico
- Perfil: nome, celular, email, sair

### Dono
- Agenda do dia
- Serviços: listar, criar, editar, excluir
- Profissionais: listar, criar, editar, excluir
- Horário de funcionamento: dias da semana, abertura, fechamento e intervalo
- Dados do estabelecimento: nome, endereço, logo, capa, slug

### Já feito depois da primeira versão
- App instalado por estabelecimento: instalando a partir de /:slug, o ícone tem o nome
  e o logo do estabelecimento e abre direto na página dele (manifesto em
  /manifests/:slug, que a Vercel repassa para a API). Cores próprias ainda não.
- Avaliações: o cliente avalia um agendamento CONCLUÍDO (1 a 5 estrelas, comentário
  opcional de até 500 caracteres), uma vez por agendamento, até 30 dias depois; pode
  editar (dentro dos 30 dias) ou apagar. O dono responde (e edita a resposta), mas não
  apaga avaliações nem tira o "Concluído" de um atendimento já avaliado.

## Depois (NÃO fazer agora)

- Pagamento online com cartão
- Bot no WhatsApp com botões (ver horários, agendar, ver planos, cancelar)
- Login por código no celular
- Assistente com IA (conversa por áudio)
- Lista de vários estabelecimentos com busca
- Busca de estabelecimentos com mapa, pelos mais próximos do usuário, com filtros por
  distância, preço e tipo (barbearia, cabeleireiro, manicure etc.)
