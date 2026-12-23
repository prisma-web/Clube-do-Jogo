# Jogos personalizados do clube

Decidido em 24/11/2026 a partir de uma ideia do Paulo: o catálogo (CGDB) ainda é pequeno, então um clube
pode adicionar **só para si** um jogo que o catálogo não tem. O jogo vale em tudo que o clube faz com
jogos, não vai para o catálogo público e vira um **pedido** para o catálogo. Quando o catálogo ganhar a
ficha oficial, ela substitui o jogo personalizado em todo lugar. Jogos que não existem (protótipos, jogos
de amigos) ficam personalizados para sempre, privados do clube.

Migração: `supabase/migrations/20261130050000_club_custom_games.sql`. Testes:
`tests/sql/club-custom-games.test.ts`.

## Modelo de dados

Um jogo personalizado **é uma linha de `public.games`** com `custom_club_id` preenchido. Por isso funciona
sem adaptação no jogo do ciclo, votos, conversa do ciclo, progresso, diário (registros, status, notas,
anotações), listas, favoritos e fotografias congeladas do ranking. Colunas novas, todas anuláveis:

| Coluna | Sentido |
| --- | --- |
| `custom_club_id` | Clube dono do jogo. `NULL` = jogo do catálogo (tudo que existia). |
| `created_by` | Quem adicionou (edita o jogo enquanto for membro). |
| `merged_into` | Jogo oficial que substituiu este (depois do merge). |
| `merged_at` | Quando o merge aconteceu. |

Restrições: `games_custom_fields` (título 1–120, ano 1950–2100, descrição ≤ 1000, até 4 plataformas,
sem `igdb_id`, capa como data URL PNG/JPEG/WebP de até 200 000 caracteres, recodificada no aparelho como as fotos de
anotações e do clube, ou como link do arquivo no R2, que só o serviço grava), `games_custom_merge_shape` e um índice único por (clube, título)
entre os jogos não mesclados. Adicionar um título que o clube já tem devolve o jogo existente.

## Visibilidade (RLS)

- **Jogos do catálogo:** inalterados, legíveis por quem está logado (e sem login, pela migração de
  perfis públicos).
- **Jogo personalizado:** política restritiva `custom_game_scope` em `games`: só membros ativos do clube
  dono (clube não arquivado) veem, mais quem já tem um registro pessoal do jogo (um ex-membro continua
  vendo o próprio diário). Para quem não pode ver, o jogo não existe (`/jogos/<id>` mostra "Jogo não
  encontrado").
- **Diário e biblioteca de outras pessoas:** decisão: **esconder**. Uma política restritiva
  `custom_game_scope` em `game_logs`, `game_statuses`, `game_progress`, `game_notes`, `backlogs`,
  `completed_games`, `favorite_games` e `game_list_items` mostra a linha de outra pessoa só se o leitor
  puder ver o jogo dela. Assim um registro público sobre um jogo privado de clube não aparece para quem
  está fora do clube, nem o título vaza por uma lista pública, favorito ou feed de amigos. A própria
  pessoa sempre vê as suas linhas. Sem login, a mesma regra vem de `anon_catalog_only`
  (`20261130060000_public_profiles.sql`), e a prévia "Ver como os outros veem" já ignora esses jogos.
- **Dados do clube** (votos, ciclos, conversa, fotografias) já eram só de membros.
- O título de um jogo personalizado nunca sai do app: a rota de personagens (`/api/games/<id>/mugshots`)
  não consulta o IGDB para ele, e a ficha não pede mídia ao catálogo.

## Escopo (gatilho `guard_custom_game_reference`)

Toda tabela com chave estrangeira para `games` (instalado por um laço sobre `pg_constraint`, então uma
tabela nova também fica coberta) recusa com `custom_game_scope` (42501):

- linha de clube (`club_id`) que aponte para um jogo personalizado de **outro** clube: o jogo não é
  levado para outro clube nem por quem participa dos dois;
- linha pessoal de quem não é membro ativo do clube dono (nem já tem histórico com o jogo);
- `club_months` (ciclo legado de clube único) e `catalog_game_links`;
- qualquer referência nova a um jogo já mesclado (`custom_game_merged`).

O gatilho `protect_custom_game` em `games` impede que outro caminho de escrita (inclusive
`project_catalog_game` ou o service role) crie, altere, apague ou "converta" uma linha personalizada;
só as funções abaixo escrevem nelas.

## Funções

| Função | Quem | O que faz |
| --- | --- | --- |
| `create_custom_game(club, title, year?, platform?, description?, cover?)` | membro ativo | Cria (ou devolve o existente com o mesmo título). Limite `notes` (20/min). Auditoria `custom_game.create`. |
| `update_custom_game(game, title, year?, platform?, description?, cover?)` | quem criou ou admin do clube | Edita; `cover` `NULL` mantém e `''` remove. Recusa jogo mesclado. |
| `delete_custom_game(game)` | quem criou ou admin do clube | Apaga só se **nada** o referencia (qualquer FK para `games` e `profiles.backdrop_game_ids`); senão `custom_game_in_use`: o jogo fica como histórico. |
| `link_custom_game_cover(game, md5, url)` | só o serviço | Troca a capa em data URL pelo link do arquivo, se o texto ainda tem esse md5. Chamada por `POST /api/media/custom-covers`. |
| `custom_game_suggestions()` | service role | Pedidos agrupados por título normalizado entre clubes, com demanda. |
| `merge_custom_game(custom, official)` | service role | Substitui o jogo personalizado pelo oficial (abaixo). |

## Telas

- **Votação do clube** ("Adicionar jogo à votação"): a busca mostra primeiro os jogos personalizados do
  clube e depois o catálogo. Sem resultado, "Nenhum jogo encontrado" oferece **Adicionar jogo
  personalizado ao clube**; com resultado, "Não achou o jogo?" oferece o mesmo. O formulário pede nome,
  ano, plataforma, capa (opcional) e descrição curta. O jogo criado aparece no topo dos resultados, pronto
  para o voto.
- **Registrar / listas / favoritos** (`GamePicker`): a busca inclui os jogos personalizados de todos os
  clubes da pessoa, com o selo, e oferece o mesmo formulário (com escolha do clube quando há vários).
- **Definir jogo do clube:** a partir da ficha ou do ranking, como antes. A ficha de um jogo personalizado
  só oferece o próprio clube.
- **Selo** (cadeado) "Personalizado · <Clube>" na ficha, no herói do ciclo, na busca do Registrar; dentro do
  clube (ranking e busca da votação) só "Personalizado".
- **Ficha:** "⋯" → Editar / Excluir jogo personalizado (quem criou ou admin). Depois do merge, a ficha do
  jogo personalizado redireciona para a oficial.

## Pedidos para o catálogo e substituição

1. **Exportar os pedidos:** `npm run custom-games:export` chama `custom_game_suggestions()` (banco local
   por padrão; produção só com `--production` e `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` no ambiente)
   e grava `.local/catalog-mvp/club-requests.json`. Demanda = 100 por clube + 20 por ciclo em que foi o
   jogo + 5 por pessoa que votou, registrou, marcou ou anotou + 1 por voto.
2. **Estúdio → Pedidos dos clubes** (`/mvp/requests`): lista por demanda, com as fichas do catálogo local
   de nome igual ou parecido ("Ficha") e as identidades do índice de prioridade ainda não coletadas ("Só
   no índice"), e o comando de merge pronto para cada candidato.
3. **Verificação (fora deste passo):** o passe de LLM que confirma se o jogo existe entra aqui: lê
   `club-requests.json`, procura o jogo nas fontes como faz a coleta (`scripts/catalog-mvp`), e, se
   houver dados para uma ficha, adiciona a identidade ao índice com prioridade igual à demanda (no banco
   de catálogo de produção: `catalog_index.demand` e `catalog_jobs`, como o pedido de um membro em
   `/api/catalog/requests`). Jogos sem ficha possível ficam personalizados; não são apagados.
4. **Substituir:** com a ficha publicada e projetada no app (abrir `/jogos/<id do catálogo>` uma vez
   projeta), `npm run custom-games:merge -- --custom <id> --official <id>` mostra o par (simulação) e,
   com `--execute`, chama `merge_custom_game`, que numa transação:
   - resolve duplicatas da mesma pessoa/clube: votos, backlog, finalizados e itens de lista ficam com a
     linha oficial; favoritos ficam com a oficial e herdam a posição de destaque; status e progresso
     ficam com a linha atualizada por último;
   - move **toda** referência (laço sobre todas as FKs para `games`), mais os registros de desfazer do
     ciclo (`club_cycle_changes`), os payloads de notificação e `profiles.backdrop_game_ids`;
   - aborta com `custom_game_merge_conflict` se uma fotografia congelada (ranking ou progresso) tiver os
     dois jogos, para alguém decidir;
   - desliga os gatilhos de usuário das tabelas movidas durante a operação (limites, guardas de
     identidade, sincronização de status) e os religa antes do fim da transação; as FKs continuam
     valendo;
   - marca o jogo personalizado com `merged_into`/`merged_at` (fica para auditoria, visível só ao clube)
     e registra `custom_game.merge` na auditoria do clube;
   - é idempotente: rodar de novo devolve `already_merged`.

   Depois do merge, votos, ciclos e conversa continuam do clube; as linhas do diário passam a seguir a
   visibilidade normal de cada pessoa (o jogo agora é público).

## Testes

`npx tsx --test tests/sql/club-custom-games.test.ts` (banco local, transação desfeita no fim):
criação e validação, visibilidade por papel (dono, admin, membros, banido, ex-membro, estranho, membro
de outro clube, anônimo), escopo de votos/ciclo/diário, esconder registros e listas públicas de quem está
fora, histórico de ex-membros, edição e exclusão, proteção contra outros caminhos de escrita, sugestões
(só service role) e o merge: nenhuma referência perdida (contagem sobre todas as FKs antes e depois),
duplicatas, desfazer do ciclo, gatilhos religados, dados do clube ainda escopados, conflito que aborta.
O modelo do Estúdio tem testes em `apps/web/src/components/catalog-mvp/club-requests-model.test.mjs`.

## Pendências

- App nativo (`apps/mobile`): mostra e usa jogos personalizados que já existem (são linhas de `games`),
  mas ainda não cria nem mostra o selo.
- O passe de LLM de verificação (item 3) e a importação automática da demanda no banco de catálogo.
- `club_ranking()` não devolve `custom_club_id`; o ranking marca os jogos personalizados lendo a lista do
  clube à parte.
