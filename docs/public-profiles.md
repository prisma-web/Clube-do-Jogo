# Perfis públicos

Decisão de produto (24/11/2026): o perfil é uma entidade da própria pessoa, da faceta pessoal e social do
app (diário, backlog, seguir), separada dos clubes. Como no Discord, em que os servidores são privados e o
perfil é o mesmo para todo mundo: aqui os clubes são privados e o perfil é igual para qualquer leitor.

## O que cada leitor vê

| Dado | Sem conta | Com conta, não segue | Seguidor | Membro de um clube em comum | A própria pessoa |
|---|---|---|---|---|---|
| Nome, avatar, bio, favoritos não escondidos, capa | sim | sim | sim | sim | sim |
| Registros, resenhas e listas públicos | sim | sim | sim | sim | sim |
| Registros e listas "Seguidores" | não | não | sim | só se seguir | sim |
| Registros e listas privados | não | não | não | não | sim |
| Seguidores e seguindo | sim | sim | sim | sim | sim |
| Biblioteca (jogos, status, consoles) | não | não | não | se a biblioteca for "Meus clubes" | sim |
| Clubes da pessoa, ciclos, votos, conversas, jogos personalizados de clube | não | não | não | só os do clube em comum, dentro do clube | sim |

Bloqueios continuam escondendo os registros e as listas de cada lado e impedem seguir.

## Como o banco garante

- `public_profile(id)` devolve o cartão e o fundo de uma conta pelo id. A tabela `profiles` não fica aberta
  (nem para `anon`), então as contas não podem ser listadas; e-mail e cargos continuam privados.
- `search_people` e `search_lists` só listam quem já publicou um registro ou uma lista com jogo do catálogo (os
  mesmos dados que `anon` já lê). Quem não publicou nada só aparece para quem segue, para quem essa pessoa
  segue e para colegas de clube. Bloqueios escondem cada lado do outro. As seções do Início (`explore_home`,
  `explore_friends`) contam só o que o leitor lê e nunca mostram jogo personalizado de clube
  (`supabase/migrations/20261203220000_explore_community.sql`).
- A página do jogo mostra as resenhas e as listas públicas que o contêm (`public_game_reviews` e `public_game_lists`,
  `supabase/migrations/20261221120000_public_game_community.sql`, por `/api/games/<id>/reviews` e `/lists`). As duas
  funções rodam como quem lê, com o RLS de cada tabela: só registro e lista `public`, nunca de perfil trancado, de quem
  bloqueou ou foi bloqueado, de conta apagada ou de jogo personalizado de clube. Spoiler vem marcado e a tela esconde o
  texto. Anotações e comentários de clube não entram. Páginas de 6, até 24 por página e deslocamento até 1000.
- "Em alta" (`trending_games`) é a mesma lista para todos, calculada uma vez por dia (04:00 de Brasília) a partir
  dos últimos 30 dias, com meia-vida de 7 dias e cada pessoa contada uma vez por jogo. Só contam sinais que a pessoa
  mostra no perfil: registros públicos ou para seguidores (status, nota, resenha, curtida), favoritos visíveis e
  listas não privadas, de contas com 7 dias ou mais, não suspensas nem apagadas e sem perfil trancado. Um jogo entra
  com pelo menos 3 dessas pessoas, e "N pessoas" é essa contagem. Nada privado conta, nem como peso nem como
  desempate: estantes (mesmo de biblioteca aberta a clubes), registros privados e o jogo do ciclo dos clubes ficam
  de fora. Jogo personalizado de clube nunca entra, e ninguém é nomeado. Bloqueios não se aplicam por leitor: a
  lista é calculada uma vez para todos e é uma contagem anônima de 3 ou mais pessoas, sem dizer quem, feita só do
  que essas pessoas já mostram no perfil. Com menos de 4 jogos o Explorar esconde a seção, e uma lista com mais de
  3 dias sem atualização não aparece (`supabase/migrations/20261210150000_trending_daily.sql`,
  `packages/domain/src/trending.ts`).
- `anon` lê os jogos do catálogo, os registros e as listas públicos e os favoritos do perfil por políticas
  de RLS que só expõem esse recorte (`supabase/migrations/20261130060000_public_profiles.sql`). Todo favorito
  aparece no perfil até a pessoa escondê-lo (`favorite_games.hidden`, `20261203170000_favorite_visibility.sql`).
- `profile_stats` e `follow_counts` contam só o que o leitor lê; `profile_follows` lista seguidores e seguindo.
- A prévia "Ver como os outros veem" usa `profile_preview_*`, que leem só as próprias linhas e aplicam a mesma
  regra do RLS para a audiência escolhida (Qualquer pessoa ou Um seguidor).
- Testes: `tests/sql/profile-audience.test.ts` (sem conta, estranho, seguidor, membro e dono) e
  `tests/sql/explore-community.test.ts` (busca, Início, amigos, bloqueios e textos da equipe) e
  `tests/sql/public-game-community.test.ts` (resenhas e listas da página do jogo). Rodam em um
  Postgres descartável com `npm run test:sql -- <arquivo>`.
- O catálogo sem conta passa pela API só em leituras `GET` (`lib/public-catalog.ts`: `/api/discover` nas
  ordens do catálogo, `/api/explore`, `/api/explore/lists`, `/api/explore/people`, `/api/search`, `/api/search/all`, `/api/lists/<id>`, `/api/profiles/<id>` (com `/diary` e `/people`), `/api/platforms/search`, `/api/games/<id>`, os personagens e as resenhas e listas do jogo). O proxy
  as limita por endereço, no banco (`consume_anonymous_request_limit`, só o service role chama: 60 por minuto
  por IPv4 ou /64 IPv6, guardado como HMAC, e 1200 por minuto para todos sem conta juntos;
  `supabase/migrations/20261130070000_anonymous_catalog_limits.sql`). No modo Cloudflare quem conta é o Worker
  (`POST /v1/limits/visitor`, em `apps/cf-api/README.md`), sem consultar o Neon. A leitura não espera por ele: cada servidor
  do site aplica os 60 por minuto na própria memória, e a recusa do Worker vale das leituras seguintes em diante. As respostas sem conta levam só as
  colunas de catálogo (`CATALOG_GAME_COLUMNS`), as mesmas que `anon` lê; amigos, votação do clube, o pedido
  de jogo ao catálogo e `/api/games/<id>/media` continuam pedindo conta.

### Sem conta no modo Cloudflare

O banco do clube dorme depois de 5 minutos parado e tem 100 CU-horas por mês no Neon. Por isso a resposta sem conta
do catálogo não consulta esse banco. Um token inválido conta como sem conta. Quem entrou lê o catálogo como em "Com conta", abaixo.

| Rota | De onde sai a resposta sem conta |
|---|---|
| `/api/discover`, `/api/search`, `/api/games/<id>/mugshots`, `/api/catalog/games/<id>` | só do banco do catálogo (`clube-cgdb`) |
| `/api/explore`, `/api/search/all` | jogos do `clube-cgdb`; resenhas, listas, pessoas, novidades e "Em alta" de uma cópia lida uma vez por hora |
| `/api/explore/lists`, `/api/explore/people` (abas Listas, Pessoas e Tudo de `/jogos`) | da mesma cópia, sem consulta própria. Sem a cópia, `503` |
| `/api/lists/<id>` (página de uma lista) | do banco do clube, na hora, sem cópia: uma lista que deixa de ser pública fecha na leitura seguinte. Usa o tempo de banco dos visitantes, abaixo |
| `/api/profiles/<id>`, `/api/profiles/<id>/diary`, `/api/profiles/<id>/people` (página de um perfil) | do banco do clube, na hora, sem cópia: um perfil que se tranca fecha na leitura seguinte. Usa o tempo de banco dos visitantes |
| Prévia do link de uma lista ou de um perfil (página e imagem) | as mesmas leituras da lista e do perfil, na hora, com `private, no-store` na imagem. Usa o tempo de banco dos visitantes |
| `/api/games/<id>/reviews`, `/api/games/<id>/lists` | da cópia das páginas de jogo, lida na mesma hora que a da comunidade |
| Prévia do link de um clube (`/c/<slug>` e a imagem) | `public_club_card`, até duas leituras por clube a cada hora cheia (uma da página, outra da imagem) |
| `GET /api/invites/<token>` e a prévia do link de convite | `preview_club_invite`, na hora, só com o nome do clube e quantos membros tem. A função devolve pessoas sem dizer quem trancou o perfil, então o site tira os nomes e as fotos. Conta no limite de visitantes e usa o tempo de banco deles |

- **Ids.** Um jogo tem o id da ficha, menos os jogos antigos ligados a uma ficha, que mantêm o id do clube. Essas
  ligações estão em `cgdb.production_game_links` (`lib/visitor-catalog.ts`), com as mesmas regras de
  `project_catalog_games`. A leitura sem conta não cria linha em `games`. A linha nasce quando alguém com conta vê o
  jogo, com o mesmo id.
- **Cópia da comunidade** (`lib/visitor-community.ts`). Na primeira leitura sem conta de cada hora cheia o site lê
  `explore_home` e até 200 pessoas (`search_people`) com o `POSTGREST_SERVICE_ROLE_KEY`, em no máximo 6 consultas, e guarda no cache de
  dados do Next e na memória de cada instância. Com rastreador o mês inteiro isso acorda o banco 24 vezes por dia, cerca de 15,5
  CU-horas por mês. `REFRESH_SECONDS` troca gasto por atraso: 2 horas gastam metade. Essas duas funções dão ao service role o mesmo que dão a `anon`, e `tests/parity/visitor-reads.test.ts` confere.
  `search_lists` não: ela conta com o RLS para esconder perfis trancados e contas excluídas, então o site nunca a chama com esse
  token. As listas da busca sem conta saem da cópia das páginas de jogo.
- **Cópia das páginas de jogo** (`lib/visitor-game-community.ts`). A Data API do Neon recusa com `401` toda chamada sem
  token, e o único token que o site tem sem uma pessoa conectada é o `POSTGREST_SERVICE_ROLE_KEY`. Com ele o site
  descobre quais jogos têm resenha ou lista pública e chama `public_game_reviews` e `public_game_lists` para cada um. Só o que
  essas funções devolvem entra na cópia. O token não passa pelo RLS, que é onde o Neon esconde contas excluídas, então o
  site tira da cópia quem não está em `profiles` com `deleted_at` vazio. `tests/parity/visitor-reads.test.ts` confere que
  essa é a única diferença para `anon` nas duas funções. A cópia lê as 1000 resenhas mais novas (até 200 jogos), as 200 listas mais novas e
  até 120 itens por jogo. Ela começa junto com a cópia da comunidade, para acordar o banco uma vez só, e o Início não espera por ela. A busca espera.
- **Prévia do clube** (`lib/share-preview/read.ts`). Uma página cuja leitura está no cache não chama o limite de visitantes nem
  o Neon. A que não está passa pelo limite antes de ler. Todo pedido da imagem que chega ao servidor conta no limite. Com o limite estourado, a página sai sem a prévia. Se o Worker não conseguir contar, o servidor conta na própria memória e a prévia continua saindo. Nome, imagem e arquivamento do clube
  levam até 60 minutos para mudar na prévia, mais 5 na imagem.
- **Tempo de banco dos visitantes** (`lib/visitor-database.ts`). Uma leitura na hora, sem cópia, só acontece dentro de uma janela. A
  primeira leitura abre a janela, e nos 10 minutos seguintes todo visitante lê à vontade. O dia (UTC) começa com 4 janelas e ganha mais uma a cada
  2 horas, até 15. Como o banco dorme 5 minutos depois da última leitura, cada janela o mantém acordado por no máximo 15 minutos: com 0,25 CU,
  até 29 CU-horas por mês, mesmo com alguém chamando sem parar. Sem isso, uma chamada a cada 5 minutos gastaria 6 CU-horas por dia
  e acabaria com a cota em 17 dias. A prévia de clube tem a própria conta, de janelas de 2 minutos: 4 no início do dia e mais uma por hora, até
  25 CU-horas por mês. Somado às cópias, o pior caso dos visitantes é de cerca de 70 CU-horas por mês. Esgotadas as janelas, a API
  responde `429` com `visitorLabels.paused` e a página mostra esse texto. Quem entrou lê com o próprio token e não passa por aqui, menos na prévia: ao
  abrir um link, o servidor ainda não sabe quem é e a lê como visitante. Só a hora de
  abertura de cada janela vai para o cache de dados do Next, que as instâncias dividem; se ele falhar, cada instância conta na própria
  memória. `tests/api/web-cf-visitor-database.test.ts` mede o tempo acordado em um dia de chamadas sem pausa. Uma rota nova que leia o banco do clube
  para quem não tem conta precisa passar por `withVisitorDatabase`.
- **Listas e pessoas em `/jogos`.** Quem entrou chama `search_lists` e `search_people` direto na Data API, com o próprio token. Sem conta a página
  usa a API do site (`readListsPage` e `readPeoplePage` em `packages/client/src/explore.ts`), porque a Data API recusaria a chamada. No app a busca pede login. Os filtros de gênero
  e ano usam só os jogos de catálogo de cada lista, guardados na cópia.
- **Página de uma lista.** `fetchPublicListDetail` (`packages/data/src/diary.ts`) lê a lista com o `POSTGREST_SERVICE_ROLE_KEY`, que não passa pelo RLS. Por isso a
  consulta pede só `visibility = 'public'`, e `public_profile` diz se o dono pode ser visto (nem trancado, nem excluído). Jogos de clube saem da
  resposta. Lista privada, "Seguidores", de perfil trancado, de conta excluída, só com jogos de clube ou inexistente recebem o mesmo `404`, com as mesmas
  duas leituras. `tests/api/web-cf-visitor-list.test.ts` confere cada caso, e `tests/parity/visitor-reads.test.ts` compara a regra com o que `anon` lê.
  No app essa página pede login.
- **Página de um perfil.** `packages/data/src/visitor-profile.ts` lê o perfil com o `POSTGREST_SERVICE_ROLE_KEY`, que não passa pelo RLS. `public_profile` decide
  primeiro se o perfil abre: trancado, de conta excluída ou inexistente recebem o mesmo `404`, sem outra leitura. Depois cada consulta pede só o que é
  público: registros e listas `visibility = 'public'`, favoritos não escondidos e nenhum jogo de clube, nem na capa. Uma lista só com jogos de clube não aparece.
  Os números saem dos registros já filtrados, porque `profile_stats` contaria os privados com esse token. Em Seguidores e Seguindo, perfis
  trancados entram só na contagem de escondidos. `tests/api/web-cf-visitor-profile.test.ts` confere cada caso, e
  `tests/parity/visitor-reads.test.ts` compara a regra e os números com o que `anon` lê.
- **Prévia de lista, perfil e convite.** O que não abre para quem não tem conta sai com o cartão neutro do site, igual ao de um link que não existe. Esgotado o tempo
  de banco, todo link sai sem título próprio e com a imagem do site. A navegação dentro do site não gera prévia (`sec-fetch-dest`), então não gasta esse tempo. O aplicativo de mensagem guarda a prévia que
  já leu, e o site não tem como apagá-la. `tests/api/web-cf-person-previews.test.ts` confere cada caso.
- **Atraso.** Quem tranca o perfil, esconde algo ou apaga a conta some da busca em até 60 minutos, e das páginas de jogo em até 72, pela soma com a CDN. No Início o limite
  é 77 minutos, pela soma da cópia, dos 5 minutos de `explore_cache` e dos 12 da CDN. Um jogo retirado do
  `clube-cgdb` some na leitura seguinte. As cópias guardadas somem em até 12 minutos na CDN da Vercel e em até 15 no
  Worker (`/v1/catalog/*`, 45 na ficha nas duas). O Worker lê da CDN, então os dois prazos podem se somar. As páginas de
  perfil e de lista leem o banco na hora.
- **Jogos da busca sem conta.** A busca lê o `clube-cgdb` a cada pedido que chega ao servidor. Só as ligações de cada
  ficha com o jogo do clube ficam no cache de dados do Next, pelo id e pela revisão da ficha.
- **Jogos no HTML de `/inicio` e `/jogos`** (`lib/page-seed.ts`). As duas páginas são estáticas e levam os jogos no próprio HTML, igual
  para todos. O Next refaz cada uma no máximo uma vez por hora, quando alguém a abre, e lê o mesmo catálogo e a mesma cópia da comunidade
  acima. Sem visita, o HTML antigo continua guardado sem prazo curto. Por isso ele leva só jogos, "Em alta" e textos da equipe, nunca resenha, lista
  ou pessoa: quem tranca o perfil ou apaga a conta não fica preso ali. O navegador busca essas seções em `/api/explore`, com os prazos acima.
  Lançamentos e "Vêm aí" são obrigatórios: se o catálogo falhar na hora de refazer, a página anterior continua no ar. Se só o banco do clube falhar,
  a página sai sem "Em alta" e sem textos da equipe até a próxima hora. `tests/api/page-seed.test.ts` confere o conteúdo.
- **Banco dormindo, suspenso ou fora do ar.** O catálogo, a busca de jogos e as fichas respondem. O Início fica sem as
  seções da comunidade, a busca sem listas e pessoas e a página do jogo sem resenhas e listas, por 10 minutos. A falha não vai para o cache: cada
  instância tenta duas vezes, espera 10 minutos (`RETRY_MS`) e lê de novo no pedido seguinte. Uma espera menor manteria o banco acordado durante uma falha longa.
- **Diferença na busca.** Sem conta, um perfil trancado não aparece na busca por nome. Com conta ele aparece. A busca
  sem conta procura só nas listas da cópia (saem das 200 públicas mais novas, menos as que a cópia descarta) e nas 200 primeiras pessoas que `search_people`
  devolve sem texto. Quem está além delas só aparece para quem entrou.
- **No navegador e no app**, a página do jogo sem conta lê `/api/catalog/games/<id>` e só vai ao banco do clube quando
  o jogo não tem ficha. Perfis, listas e convites passam pela API do site. Textos da equipe ainda são lidos direto da Data
  API, que recusa a chamada sem token.

`robots.txt` pede aos buscadores que não abram `/perfil`, `/listas`, `/convite` e `/novidades`. Essas páginas leem o
banco do clube, e um rastreador gastaria o tempo de banco dos visitantes. Quem tem o link abre
normalmente. O catálogo continua aberto: `/jogos` e a API em que essas páginas se apoiam não ficam bloqueados, para o
buscador conseguir montar a ficha. Uma ficha de jogo sem registro no catálogo (jogo antigo do clube) ainda lê o banco
do clube quando o rastreador a abre. `tests/api/robots.test.ts` confere a regra.

### Com conta

A resposta de quem entrou sai sempre com `private, no-store` e passa pelo `api_gate`. O que o site guarda no cache de
dados do Next (`lib/catalog-cache.ts`) e divide entre os membros é só o catálogo, sem nada de quem pediu:

| Cópia | Chave | Nova por | No máximo |
|---|---|---|---|
| `catalog-search`: fichas de uma página de jogos sem texto de busca (populares, recentes, "Vêm aí") | ordem, página e filtros | 2 min | 12 min |
| `catalog-member-games`: linhas de `games` dessas fichas | id e revisão de cada ficha | 1 h | 7 dias |
| `ranked-games`: jogos de "Em alta" do Início | ids | 2 min | 12 min |

- Uma busca com texto não usa essas cópias: lê o `clube-cgdb` e o banco do clube a cada pedido. Medida em produção em
  23/12/2026 com a cópia, a busca em tudo ficou cerca de 12 ms mais lenta e uma busca nova não ficou mais rápida.
- Toda chave leva também o endereço do banco do clube, então trocar de banco não reaproveita cópia do anterior.
- Um jogo que falta na cópia das linhas é lido de novo a cada pedido, fora do cache.
- Passado o primeiro prazo, a próxima leitura recebe a cópia e a renova em segundo plano. Passado o segundo, ela espera o banco.
- As linhas levam só as colunas de `publicCatalogGame` e `release_date`. Quem adicionou o jogo e o mês em que venceu ficam de fora.
- Um jogo retirado do `clube-cgdb` some da busca com texto na leitura seguinte, e das outras páginas de jogos em até 12 minutos. Uma ficha com revisão
  nova troca a linha junto com a página.
- A linha em `games` é criada antes de o jogo aparecer para qualquer membro, então votar e guardar funcionam na hora.
- `friends`, `ranking`, listas, pessoas e a votação do clube não entram em cópia nenhuma.
- Quem muda `games` ou as ligações sem subir a revisão da ficha precisa limpar a etiqueta `catalog`
  (`docs/deploy-runbook.md`, "Cache do catálogo com conta").

## No app

- Sem conta, perfis, subpáginas do perfil, listas, Início, Buscar e páginas de jogo abrem em `PublicChrome`;
  clubes, biblioteca, anotações e conta pedem entrada. Ações (seguir, registrar, listas) levam a
  `/entrar?next=<página>` e voltam.
- Na ficha do jogo sem conta, Registrar, ♥ e lista viram um só "Entrar para registrar"; não há resumo, notas
  nem "Nos seus clubes", e as imagens da galeria e dos personagens não oferecem "usar como avatar". Em
  Buscar sem conta os cartões só abrem a ficha (sem a roda nem o "…") e não há pedido de jogo ao catálogo.
