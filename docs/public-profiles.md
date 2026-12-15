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
  `tests/sql/explore-community.test.ts` (busca, Início, amigos, bloqueios e textos da equipe). Rodam em um
  Postgres descartável com `npm run test:sql -- <arquivo>`.
- O catálogo sem conta passa pela API só em leituras `GET` (`lib/public-catalog.ts`: `/api/discover` nas
  ordens do catálogo, `/api/explore`, `/api/search`, `/api/search/all`, `/api/platforms/search`, `/api/games/<id>` e os personagens). O proxy
  as limita por endereço, no banco (`consume_anonymous_request_limit`, só o service role chama: 60 por minuto
  por IPv4 ou /64 IPv6, guardado como HMAC, e 1200 por minuto para todos sem conta juntos;
  `supabase/migrations/20261130070000_anonymous_catalog_limits.sql`). No modo Cloudflare quem conta é o Worker
  (`POST /v1/limits/visitor`, em `apps/cf-api/README.md`), sem consultar o Neon. As respostas sem conta levam só as
  colunas de catálogo (`CATALOG_GAME_COLUMNS`), as mesmas que `anon` lê; amigos, votação do clube, o pedido
  de jogo ao catálogo e `/api/games/<id>/media` continuam pedindo conta.

## No app

- Sem conta, perfis, subpáginas do perfil, listas, Início, Buscar e páginas de jogo abrem em `PublicChrome`;
  clubes, biblioteca, anotações e conta pedem entrada. Ações (seguir, registrar, listas) levam a
  `/entrar?next=<página>` e voltam.
- Na ficha do jogo sem conta, Registrar, ♥ e lista viram um só "Entrar para registrar"; não há resumo, notas
  nem "Nos seus clubes", e as imagens da galeria e dos personagens não oferecem "usar como avatar". Em
  Buscar sem conta os cartões só abrem a ficha (sem a roda nem o "…") e não há pedido de jogo ao catálogo.
