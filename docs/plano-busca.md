# Plano aprovado da busca de estabelecimentos

6 etapas, uma por vez. Marque cada etapa como [FEITA] quando estiver em produção.

1. [FEITA] Migração (tipo, latitude, longitude, geocoded_address, is_demo, unaccent), geocoding na API
   (BrasilAPI e depois Nominatim), componente de mapa (MapLibre + OpenFreeMap), Tipo e pino em Ajustes e no
   cadastro, workflow "Preencher coordenadas".
2. [FEITA] Busca na API, com testes.
3. [FEITA] Tela Buscar no modo Lista, com a aba no menu do cliente (Início, Buscar, Agendamentos, Perfil) e /buscar
   público sem login.
4. [FEITA] Modo Mapa.
5. [FEITA] Uns 10 estabelecimentos fictícios em bairros de Curitiba no seed, com is_demo, agendamento bloqueado com o
   aviso "Estabelecimento de demonstração: agende na Barbearia Demonstrativa".
   Também na etapa 5: na ordem "Melhor avaliação", quem tem poucas avaliações não pode ficar na frente de
   quem tem muitas só por ter nota perfeita (ex.: 5,0 com 2 avaliações na frente de 4,3 com 279). Ordenar por
   uma média que dá menos peso a quem tem poucas avaliações (média bayesiana: puxa a nota para 3,5 até juntar
   avaliações suficientes). A nota mostrada no card continua sendo a média de verdade.
6. [FEITA] CLAUDE.md e README.

## Etapa 2, como foi aprovada

- Rota POST /public/search (POST para a localização ir no corpo do pedido, nunca na URL nem nos logs).
- Recebe: texto (nome do estabelecimento ou de um serviço, sem ligar para acentos), tipo, distância máxima
  (1, 3, 5, 10 km ou qualquer), faixa de preço, ordem (mais perto, menor preço, melhor avaliação) e página
  (20 por página).
- Localização, nesta ordem: posição do celular; CEP do endereço do Perfil (a API lê no banco quando o cliente
  está logado); bairro ou CEP digitado (a API transforma em coordenadas, BrasilAPI e depois Nominatim). A
  resposta devolve a posição usada, para a tela reaproveitar nas próximas páginas. Nunca guardar no banco nem
  escrever no log.
- Sem localização: "mais perto" fica indisponível e a ordem padrão é por avaliação.
- Preço: o do serviço buscado; sem busca, o do serviço mais barato e ativo.
- Fora da busca: estabelecimento sem serviço ativo, serviços/itens desativados ou excluídos. Sem coordenadas:
  aparece sem distância e sai quando há filtro de distância.
- Cada resultado: nome, slug, logo, tipo, bairro, cidade, nota, número de avaliações, "a partir de",
  distância, coordenadas e isDemo. Nunca CPF/CNPJ, telefone ou dados do dono.
- Versão leve da mesma busca para o modo Mapa, devolvendo só os pinos (até 300).
- Distância calculada no banco (Haversine), sem extensão nova.
- Testes: filtros de tipo, distância e preço; busca por nome e por serviço sem acento; as 3 ordens; sem
  coordenadas; localização pelo CEP do Perfil e por bairro digitado (com geocoding simulado); paginação;
  versão de pinos; nenhum dado privado; parâmetros inválidos dão 400; a localização não aparece em log.

### Etapa 2: como ficou (detalhes da implementação)

- Rotas: `POST /public/search` (lista, 20 por página) e `POST /public/search/pins` (mapa, até 300, só quem tem
  coordenadas). Código em api/src/lib/search.ts, testes em api/test/search.test.ts.
- Bairro digitado vale mais que o CEP do Perfil: a tela só manda `place` quando o cliente digitou de
  propósito. Ordem final: posição do celular, bairro/CEP digitado, CEP do Perfil.
- Bairro digitado não encontrado: a busca segue sem localização e a resposta traz `placeStatus: "not_found"`
  (ou `"error"` se o serviço de mapa não respondeu), para a tela avisar.
- A resposta traz `sort` e `maxKm` que valeram de verdade (sem localização: `rating` e `null`).
- "Serviço ativo" = ativo, não excluído e feito por pelo menos um profissional ativo (mesma regra da página
  do estabelecimento).

### Etapa 3: como ficou (detalhes da implementação)

- Tela em web/src/search/ (SearchPage, card, gavetas de localização e de filtros). Regras sem tela em
  search.ts (testes em search.test.ts).
- /buscar é público. Cliente logado vê com o menu de baixo (Início, Buscar, Agendamentos, Perfil); visitante e
  dono veem sem menu, com "Entrar" para o visitante. "buscar" virou link reservado na API.
- Localização ao abrir: celular, se a permissão já foi dada antes (sem perguntar); senão o endereço do Perfil;
  senão nenhuma (lista por avaliação com aviso e botão "Informar localização").
- Busca e localização ficam só na memória enquanto o app está aberto (abre um estabelecimento e volta: a mesma
  busca). Nada salvo no aparelho; "Sair" limpa.
- Card mostra o bairro (ou a cidade, sem bairro) ao lado do "a partir de".
- "Lista / Mapa" já no lugar; Mapa desligado com "em breve" até a etapa 4.

### Etapa 4: como ficou (detalhes da implementação)

- "Lista / Mapa" troca entre os cards e o mapa (web/src/search/SearchMap.tsx), com a mesma busca e os mesmos
  filtros. A escolha fica na memória (abre um estabelecimento e volta: continua no Mapa).
- Os pinos vêm de POST /public/search/pins com a posição que a lista já resolveu (bairro digitado e CEP do
  Perfil não são procurados duas vezes). Até 300; quem não tem posição aparece só na Lista, e o resumo em cima
  do mapa avisa ("1 sem posição no mapa aparece só na lista").
- O mapa enquadra todos os pinos (e o ponto da pessoa, quando a posição é do celular). Tocar num pino centraliza
  nele e abre um card pequeno (logo, nome, tipo, distância, Demonstração, nota e "a partir de"); o card todo abre
  a página do estabelecimento. Tocar fora fecha.
- Usa só o MapView de components/map (nada mudou lá dentro). O MapLibre continua só carregando quando o mapa
  aparece.

### Etapa 5: como ficou (detalhes da implementação)

- 10 estabelecimentos fictícios em bairros de Curitiba (api/src/demo/seed-fictional.ts), criados junto com a
  demo (seed, workflow "Recriar demo" e "Restaurar demonstração"). Tipos, preços e notas variados; um sem
  avaliações e um com 5,0 e só 2 avaliações. Posição fixa (centro aproximado do bairro), endereço e telefone
  fictícios.
- Donos com email @kortaki.demo (recriar a demo apaga e recria) e senha aleatória: ninguém entra como eles.
  Link já usado por um estabelecimento de verdade: o fictício é pulado.
- Avaliações escritas pelos clientes demo com conta (nunca pelos "sem login"), em atendimentos concluídos
  dos últimos dias.
- Agendar ou assinar num fictício: 403 "Estabelecimento de demonstração: agende na Barbearia Demonstrativa",
  para qualquer conta (antes da regra das contas demo). A página mostra o aviso com o link para a demo, sem o
  botão "Agendar horário"; /:slug/agendar mostra só o aviso. Ligar, WhatsApp e mapa mostram "Contato e
  endereço fictícios" (a API manda demo: true e fictional: true).
- "Melhor avaliação" ordena pela média do card (1 casa), da maior para a menor; empate: mais avaliações primeiro;
  sem avaliação no fim. Só quem tem de 1 a 3 avaliações usa (4 × 2 + soma das notas) ÷ (2 + avaliações), para
  um 5,0 com 1 ou 2 cair algumas posições. (A primeira versão usava 3,5 × 10 para todos e a lista parecia fora
  de ordem.) Também desempata as outras ordens. O card mostra a média de verdade.

### Ajustes depois da etapa 5

- Tipo novo "Cabeleireiro(a)" (HAIRDRESSER, migração 20261224090000_hairdresser_type), para quem corta cabelo
  mas não faz barba. Ordem: Barbearia, Cabeleireiro(a), Salão de beleza, Manicure/Pedicure. Vale no cadastro,
  em Ajustes e no filtro. Fictício: "Cabeleireira Rebouças" (agora são 11).
- Filtros: os chips quebram para a linha de baixo quando não cabem ("Limpar filtros" numa linha só dele, centralizado embaixo, quando há filtro), sem
  rolagem lateral.
- Mapa: cada pino tem uma etiqueta com o nome (cortado com "..." se for longo) e a distância embaixo; sem
  localização, só o nome. Tocar no pino ou na etiqueta abre a página do estabelecimento (o card pequeno saiu).
  A distância vem nos pinos (POST /public/search/pins devolve distanceKm).
- Etiquetas que não cabem: os mais perto têm prioridade. Cada etiqueta tenta ficar em cima do pino e, se não
  couber, embaixo; nunca cobre outro pino nem passa da borda do mapa. As que não cabem esperam mais zoom. Os
  pinos sempre aparecem. Regra em web/src/components/map/labels.ts (testes em labels.test.ts).
