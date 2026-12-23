# Kortakí

App de agendamento para barbearias, salões de beleza e manicures/pedicures.
Projeto de portfólio do Luan (GitHub: mcdcwb/kortaki).

## Regras para o Claude

- NUNCA adicionar "Co-Authored-By: Claude" nem qualquer menção ao Claude nos commits ou PRs.
- Pode fazer push quando o usuário pedir. Se a mudança tiver migração de banco, fazer o commit mas NÃO fazer
  push: avisar que precisa fazer a cópia de segurança no Neon antes, e só fazer o push depois que o usuário
  confirmar.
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
- O cliente chega pelo link que o dono compartilha ou pela aba "Buscar".

## Regras de negócio

- O dono cadastra serviços com nome, preço e duração em minutos.
  A duração já inclui tudo (lavar cabelo, limpeza etc.).
- Os horários livres são calculados a partir da duração do serviço,
  do horário de funcionamento, dos intervalos e dos agendamentos já marcados
  de cada profissional.
- Um horário não pode ser marcado duas vezes para o mesmo profissional.

## Primeira versão (o que entra agora)

### Cliente (menu fixo embaixo: Início, Buscar, Agendamentos, Perfil; "Buscar" veio depois, ver "Busca")
- Início: página do estabelecimento (capa, nome, endereço, horário, lista de serviços)
- Fluxo de agendar: serviço -> profissional (ou "qualquer um") -> data e horário -> confirmar
- Agendamentos: próximos (com cancelar) e histórico
- Perfil: nome, celular, email, sair

### Dono
- Agenda do dia: resumo em cima (Atendidos e Agendados com quantidade e valor, "X pelo plano"; Faltas e
  cancelados; dia passado sem "Agendados", dia futuro só "Agendados" e "Cancelados") e seções: Agendados (sempre
  aberta e visível mesmo vazia, só com o título "Agendados (0)"; o próximo em destaque hoje), Atendidos (recolhida, com quantidade e valor no título), Faltas (só se tiver), Cancelados
  (recolhida). Atendidos e Cancelados aparecem sempre; vazias, só o título apagado, sem setinha. Card com o valor pago no local e uma setinha com o menu de ações (concluído/não compareceu depois de
  começar, cancelar antes de terminar, WhatsApp); etiqueta de status embaixo do nome.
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

- Vários serviços no mesmo agendamento:
  - O cliente marca até 4 serviços diferentes. Eles ficam na ordem da lista do
    estabelecimento (por nome), não na ordem em que o cliente tocou.
  - Cada serviço tem "tempo de limpeza/preparo incluído" (0 até a duração). Duração total =
    soma das durações − limpeza de todos menos o último.
  - Só aparecem os profissionais que fazem TODOS os serviços ("Qualquer um" também).
  - É um agendamento só (tabela appointment_services guarda cada serviço, com preço e plano).
    Cancelar, concluído/não compareceu, avaliação e "Adicionar à agenda" valem para o todo.
  - Plano: cada serviço gasta um uso do item dele; o que o plano não cobre é pago no local.
  - A API ainda aceita "serviceId" (um serviço só) para apps instalados antes da mudança.
  - Na confirmação, "+ Adicionar outro serviço" (some com 4) abre a lista para marcar ou
    desmarcar (fica pelo menos 1). Se o profissional não faz algum, vai para a escolha de
    profissional; se o horário não cabe mais, para a escolha de horário (mesmo dia e
    profissional); senão volta direto para a confirmação.
- Preço do plano na tela: cliente logado com plano ativo no estabelecimento vê os serviços do
  plano a R$ 0,00 (preço original riscado + "No seu plano · X") na página, nos passos do
  agendamento e no total. Antes do dia é estimativa pelo período atual; limite usado mostra
  o preço normal com "Limite do plano atingido este mês" (ou "nesta semana"). Na
  confirmação vale o que a API calcula para o dia escolhido.
- Início do cliente, "Agendar novamente": um card com o último agendamento não cancelado
  (concluído tem preferência). O botão abre o agendamento com os mesmos serviços e
  profissional, só com o que ainda vale (serviço ou profissional desativado fica de fora).
- Planos de assinatura com pagamento online (Stripe em MODO TESTE, Checkout + webhook):
  - Cada estabelecimento cria planos (nome, descrição, preço mensal, serviços incluídos).
    Cada serviço: N por mês, ou ilimitado com limite opcional por semana (segunda a domingo).
  - "Mês" = período pago no Stripe. Não acumula. Uso = agendamentos cobertos não cancelados
    (cancelou, o uso volta; "não compareceu" conta).
  - Só assinatura em dia (ACTIVE) cobre. Agendamento depois da próxima cobrança é coberto
    (conta no período seguinte) só se a assinatura vai renovar. Pagamento pendente ou
    marcada para cancelar: preço normal. O que já estava marcado continua coberto.
  - Um plano por estabelecimento por cliente. Plano com assinantes: os serviços não mudam; nome,
    descrição, ativo e valor sim (valor novo só para quem assinar depois; subscriptions.price_cents
    guarda o que cada um paga, e é o que "Meus planos" e a lista de assinantes mostram).
  - Quem confirma pagamento é o webhook do Stripe (/stripe/webhook), nunca a tela de volta.
- Stripe Connect (plano em docs/plano-connect.md; conta Stripe do Kortakí é do Brasil):
  - Cobrança de destino: a assinatura fica na conta do Kortakí e cada cobrança vai para a conta
    conectada do estabelecimento (on_behalf_of + transfer_data.destination), menos
    KORTAKI_FEE_PERCENT (padrão 0, fixa na assinatura ao ser criada). Quem paga a taxa do Stripe e as
    contestações é o Kortakí: em produção, KORTAKI_FEE_PERCENT precisa cobrir a taxa do Stripe.
  - Ajustes > "Receber pagamentos": Não conectado / Cadastro pendente / Ativo. Cadastro hospedado pelo
    Stripe (conta v1 com controller igual ao Express), volta em /painel/ajustes?stripe=voltou (ou
    ?stripe=expirou, que pede outro link sozinho). Ativo = charges_enabled + card_payments e transfers
    ativos; mostra o link do painel Express. O estado vem do webhook /stripe/connect-webhook
    (account.updated, account.application.deauthorized; segredo STRIPE_CONNECT_WEBHOOK_SECRET) e é
    conferido de novo ao abrir Ajustes enquanto pendente. CPF/CNPJ nunca vão do app para o Stripe.
  - Accounts v1 precisa estar liberado em dashboard.stripe.com/settings/developers/api-policies (o Stripe
    bloqueia em integrações novas), na área restrita e na produção. PENDÊNCIA antes de uso comercial:
    migrar para o Accounts v2 (detalhes em docs/plano-connect.md).
  - Só assina com conta Ativa: o dono vê "Conecte sua conta para vender planos" em Planos, o cliente vê
    "Assinatura indisponível no momento". A conta conectada nunca vai em rota pública.
  - Um produto e um preço por plano no Stripe (plans.stripe_product_id/stripe_price_id), criados no
    primeiro checkout com chave de idempotência. Valor mudou: preço novo e o antigo arquivado.
  - Demo: o dono demo vê o card sem poder conectar; os planos da demo vão para a conta de teste
    STRIPE_DEMO_ACCOUNT_ID (npm run stripe:demo-account). Sem ela, a demo fica sem "Assinar".
  - Assinaturas de teste de antes do Connect continuam até cancelarem (dinheiro na conta do Kortakí).

- CPF e CNPJ (validação e máscara com o pacote cpf-cnpj-validator; Zod na API):
  - Cadastro de cliente: CPF obrigatório e único, guardado só com números. No banco a coluna
    é opcional porque as contas antigas não têm CPF.
  - Conta antiga sem CPF: banner no Início e formulário no Perfil; informa uma vez só. Sem CPF
    a API recusa o agendamento, e a confirmação pede o CPF ali mesmo.
  - Perfil: nome e CPF bloqueados (também na API), CPF escondido (***.456.789-**). Email e senha
    trocam pedindo a senha atual; contas @kortaki.demo não trocam.
  - Estabelecimento: "CPF ou CNPJ" opcional no cadastro e nos dados do negócio (CNPJ pode ter
    letras, formato novo da Receita).
  - Privacidade: a API nunca envia o CPF inteiro (nem para o próprio cliente), o CPF/CNPJ não
    aparece em rotas públicas nem para outros usuários, e o log de erros esconde esses números.

- Endereço do cliente (Perfil, seção "Endereço" recolhível, começa fechada):
  - Opcional, mas começou a preencher: CEP, rua, número, bairro, cidade e estado obrigatórios
    (complemento opcional). Mesmas regras na tela e na API (Zod). "Remover endereço" apaga.
  - Busca de CEP no navegador (web/src/lib/cep.ts): ViaCEP; se falhar ou passar de 4 s,
    BrasilAPI. Preenche rua, bairro, cidade e estado (editáveis) e vai para o Número.
  - Só o próprio cliente vê: nunca em rotas públicas, para o dono ou nos logs (erros do banco
    vão para o log só com o tipo do erro, sem os dados).

- Endereço do estabelecimento nos mesmos campos do cliente (componente AddressFields, com a
  busca de CEP). Em Ajustes > Dados do negócio, salva com "Salvar alterações"; CEP, rua,
  número, bairro, cidade e estado obrigatórios (também na API).
  - O texto antigo ("rua, número e complemento" num campo só) foi separado pela migração quando
    o formato era claro; senão foi inteiro para a rua. O original fica em address_legacy.
  - Endereço incompleto: aviso "Complete o endereço do seu estabelecimento" em Ajustes.
  - Telas, links de mapa e "Adicionar à agenda" montam o endereço completo
    ("Rua X, 123 - Sala 2, Bairro, Cidade - UF"). A API ainda manda "address" (a linha da rua)
    para apps instalados antes da mudança.

- Entrar/criar conta vindo de um estabelecimento: "?voltar=" leva de volta para a página (ou
  para a confirmação do agendamento, com tudo escolhido). Dono vai sempre para o painel; sem
  "voltar", o cliente vai para o Início. Só aceita páginas do próprio app (auth/redirect.ts).
  Na confirmação, se o horário não estiver mais livre, avisa e leva para escolher outro.

- Demonstração (/barbearia-demo, "Barbearia Demonstrativa", seed em api/src/demo/seed-demo.ts):
  - 5 serviços feitos pelos 3 profissionais, 2 planos (cliente demo com o "Plano Corte e Barba").
    Endereço e telefones fictícios: na página, ligar, WhatsApp e mapa só mostram
    "Contato e endereço fictícios (demonstração)". Logo e capa em web/public/demo/.
  - O seed só apaga e recria a demo (/barbearia-demo, os fictícios da busca e as contas @kortaki.demo) e
    não cria nada no Stripe. Workflow "Recriar demo" roda a cada 1 hora (e na mão).
  - 11 estabelecimentos fictícios em bairros de Curitiba (api/src/demo/seed-fictional.ts), para a busca ter o
    que mostrar: is_demo, tipos, preços e notas variados (um sem avaliações, um com 5,0 e só 2), posição fixa,
    endereço e telefone fictícios. Donos @kortaki.demo com senha aleatória (ninguém entra). Link já usado por
    um estabelecimento de verdade: o fictício é pulado. Avaliações dos clientes demo com conta.
  - Ninguém agenda nem assina num fictício (nem conta de verdade): "Estabelecimento de demonstração: agende na
    Barbearia Demonstrativa". A página mostra esse aviso com link para a demo, sem "Agendar horário"; a API
    manda fictional: true (e demo: true, para os contatos fictícios).
  - "Restaurar demonstração" (Perfil do cliente demo e Ajustes do dono demo): POST /demo/restore,
    só contas demo, uma vez por minuto no total; devolve um login novo.
  - Contas demo só agendam, favoritam, avaliam e assinam na demo; em outro estabelecimento:
    "Conta de demonstração: agende na Barbearia Demonstrativa".

- Resumo do dono (/painel/resumo, aba depois de Equipe; o painel abre na Agenda; GET /owner/reports, cálculo em api/src/lib/reports.ts):
  - Períodos: Hoje, Esta semana (seg a dom), Este mês, Mês passado e Personalizado (até 366 dias), no fuso
    do estabelecimento. Comparação com o período anterior até o mesmo ponto ("semana passada até agora").
  - Atendido = já terminou e não foi cancelado nem "Não compareceu". Preço = o guardado no agendamento.
    Serviço do plano conta a R$ 0,00. Vários serviços = um atendimento (cada serviço conta na lista).
  - Faturamento total = avulsos atendidos + pagamentos de plano (tabela plan_payments, gravada pelo
    webhook invoice.paid; valor zero não grava; a mesma fatura conta uma vez). Ticket médio = avulsos ÷
    atendimentos com algo pago no local. "Previsto" (períodos ainda não acabados) não entra no total.
  - Demo com uns 3 meses de histórico e pagamentos de plano.

- Agendamento feito pelo dono (Agenda > "+ Novo", /painel/agenda/novo; POST /owner/appointments):
  - Cliente com conta que já agendou aqui (sugestão): vai para a conta dele, com o plano aplicado.
  - Cliente sem conta vira usuário "sem login" (users.created_by_establishment_id): só nome e celular, sem
    email, senha nem CPF (o banco confere). Não entra no app, não recebe lembrete, não avalia e só aparece
    nas sugestões do estabelecimento que o criou. Reaproveitado pelo celular só no mesmo estabelecimento;
    nunca ligado a uma conta de verdade.
  - Sem exigência de CPF. "Outro horário" = encaixe a qualquer hora (até fora do expediente, e hoje mesmo
    se já começou), desde que não fique por cima de outro agendamento do profissional.
  - Profissional: "Qualquer um" primeiro (vem marcado sem o filtro de profissional da agenda). Junta os horários
    de quem faz todos os serviços; ao tocar no horário mostra "Livres: ..." com um já escolhido (mesma regra do
    cliente: menos agendamentos no dia) e o dono pode trocar. No encaixe, o app escolhe quem não tem nada no
    horário. Ao salvar, se o escolhido foi ocupado no meio tempo, a API fica com outro livre ou recusa.
  - Etiqueta "Agendado pelo estabelecimento" (booked_by_owner); entra no Resumo. Depois: "Enviar
    confirmação no WhatsApp" com a mensagem pronta.

- Modo claro e escuro (web/src/lib/theme.ts): "Automático" (segue o celular, padrão), "Claro" e "Escuro", salvo
  no aparelho (localStorage "kortaki.theme"). Troca em Perfil e Ajustes ("Aparência") e no sol/lua da tela Entrar.
  - Script no <head> do index.html aplica o tema antes do primeiro desenho (sem piscar branco), com theme-color e
    color-scheme (campos nativos, calendário, rolagem). Tela de abertura do Android: fundo escuro fixo (#141416).
  - Telas usam só cores com nome de index.css (bg-page, bg-card, text-ink, ring-line, bg-accent, text-ok/danger/
    warn/plan...). Cor solta da paleta ou hex nas telas faz o teste theme-colors.test.ts falhar.

- Tela de abertura do app (components/SplashScreen.tsx, regras em lib/splash.ts): logo e nome do estabelecimento
  em /:slug (sem logo, a inicial no estilo do ícone), senão o "K" e "Kortakí". Fundo #141416 nos dois temas, igual
  ao background_color dos manifestos. Some com fade quando o login e os dados da página chegam; carregou em menos
  de 0,5 s (contando de quando o app começa a buscar dados), não aparece. No app instalado o fundo escuro fica desde
  o começo (index.html, classe splash-boot). Depois de 5 s: "Preparando tudo..."; enquanto ela aparece, a faixa
  "Ligando o servidor..." fica escondida. Nome e logo do último estabelecimento ficam no aparelho
  (localStorage "kortaki.lastEstablishment", só dados públicos).
- Excluir serviço, profissional e plano sem quebrar o histórico (coluna deleted_at):
  - Nas listas do dono, os desativados ficam em "Desativados (X)" no fim (recolhida, começa fechada), com
    "Reativar" e "Excluir". Excluir só existe ali (não na tela de editar). Excluído não volta nem se edita (404) e
    some de tudo (listas do dono, Desativados, página pública, agendamento, planos novos).
  - Nunca usado: apaga de verdade. Já usado: marca como excluído (e desativado); agendamentos antigos,
    histórico do cliente e Resumo continuam com o nome e o valor.
  - Serviço num plano ativo (ou desativado com assinante em dia): recusa "Este serviço faz parte do plano X.
    Remova-o do plano antes de excluir." Plano com serviço excluído não reativa até tirar o serviço.
  - Profissional com agendamento marcado à frente: recusa. Plano com assinante em dia: recusa (desativar).

- Tipo e posição no mapa do estabelecimento (começo da aba "Buscar"):
  - Tipo: Barbearia, Cabeleireiro(a) (corta cabelo, mas não faz barba), Salão de beleza ou Manicure/Pedicure. Obrigatório no cadastro e escolhido em Ajustes.
    Os antigos sem tipo (a migração só preencheu quando o nome deixava claro) veem um aviso em Ajustes.
  - Latitude e longitude calculadas na API (lib/geocoding.ts) quando o dono salva e o endereço mudou
    (geocoded_address guarda o endereço usado). Nominatim com no máximo 1 pedido por segundo e o app
    identificado. Para um CEP, BrasilAPI antes. Não achou: aviso para o dono marcar no mapa. O pino
    arrastado em Ajustes vale até o endereço mudar.
  - Mapa só em components/map/ (interface própria; trocar por Google Maps mexe só ali). MapLibre GL JS +
    OpenFreeMap público ("positron" no claro, "dark" no escuro), sem chave e com uso comercial permitido.
    Créditos do OpenFreeMap e do OpenStreetMap sempre visíveis. Só carrega quando o mapa aparece (fora do
    precache do PWA).
  - O OpenFreeMap público é mantido por doações e pode mudar: a alternativa é hospedar o próprio ou trocar
    o componente.
  - Preencher os antigos: workflow "Preencher coordenadas" (manual, npm run geocode:backfill).
  - is_demo marca os estabelecimentos fictícios (só o seed cria).

- Busca (/buscar; plano e detalhes de cada etapa em docs/plano-busca.md):
  - Aberta para todos, sem login. Cliente logado vê com o menu de baixo; visitante e dono, sem menu (visitante
    com "Entrar", que volta para a busca). "buscar" é link reservado.
  - API: POST /public/search (lista, 20 por página) e POST /public/search/pins (mapa, até 300, só quem tem
    posição). POST para a posição ir no corpo do pedido, nunca na URL nem nos logs. Código em
    api/src/lib/search.ts.
  - Filtros: texto (nome do estabelecimento ou de um serviço, sem ligar para acentos), tipo, distância (1, 3,
    5, 10 km ou qualquer), faixa de preço e ordem (mais perto, menor preço, melhor avaliação). Preço = o do
    serviço buscado; sem texto, o do serviço ativo mais barato ("a partir de").
  - Fora: estabelecimento sem serviço ativo (ativo, não excluído e feito por um profissional ativo). Sem
    posição: aparece sem distância, sai com filtro de distância e não aparece no Mapa.
  - Localização, nesta ordem: posição do celular; bairro ou CEP digitado (a API transforma em coordenadas);
    CEP do endereço do Perfil (cliente logado). A resposta devolve a posição usada e as próximas páginas a
    reaproveitam. Nunca guardada no banco, no aparelho nem no log. Ao abrir: celular se a permissão já foi
    dada antes, senão o endereço do Perfil, senão nenhuma.
  - Sem localização: "mais perto" indisponível, ordem por avaliação, aviso com "Informar localização". Bairro
    não encontrado: mensagem clara (placeStatus) e a busca segue sem localização.
  - "Melhor avaliação": maior nota primeiro (a média do card, com 1 casa), empate = mais avaliações, sem avaliação
    no fim. Só quem tem de 1 a 3 avaliações é puxado para 4,0 (conta 2 avaliações a mais de nota 4): 5,0 com 2
    conta como 4,5. O card mostra a média de verdade.
  - Tela (web/src/search/): campo de busca, origem da localização com "Trocar", chips de filtro que quebram
    linha (sem rolagem lateral) e abrem a gaveta de baixo, "Lista / Mapa". Card: logo, nome, tipo, distância,
    nota, bairro, "a partir de" e etiqueta "Demonstração". Busca, localização e Lista/Mapa ficam só na memória
    enquanto o app está aberto; "Sair" limpa.
  - Mapa: mesmos filtros; cada pino com etiqueta (nome cortado com "..." e a distância embaixo). Tocar no pino
    ou na etiqueta abre a página. Etiquetas que não cabem: os mais perto primeiro, em cima do pino ou embaixo,
    nunca cobrindo outro pino nem passando da borda; as outras aparecem com zoom (components/map/labels.ts).

## Depois (NÃO fazer agora)

- Bot no WhatsApp com botões (ver horários, agendar, ver planos, cancelar)
- Login por código no celular
- Assistente com IA (conversa por áudio)
