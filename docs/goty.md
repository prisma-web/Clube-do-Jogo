# GOTY 2026

O GOTY 2026 (Bolão do The Game Awards, Seu GOTY e o mural) é **da conta**: cada pessoa preenche uma vez e
vale em todo lugar, com ou sem clube (decisão de 03/12/2026; antes era do clube legado). O clube deixa de
guardar respostas e vira um filtro sobre pessoas.

## Quem vê o quê

| | Não segue, sem clube em comum | Seguidor | Membro de um clube em comum | Bloqueio (dos dois lados) |
|---|---|---|---|---|
| Edição, categorias, indicados, vencedores | sim | sim | sim | sim |
| Nos rankings e no mural | não | sim | sim | não |
| Palpites e escolhas de uma pessoa, pelo id dela | sim | sim | sim | não |

- Segue o perfil público (docs/public-profiles.md): quem abre um perfil abre o GOTY da pessoa, mas ninguém
  lista as contas que participaram. O GOTY pede conta; sem conta nada é lido.
- Os palpites dos outros aparecem desde que são dados, como sempre foi: não há trava de revelação. Depois do
  prazo ninguém muda os próprios palpites; Seu GOTY tem a própria chave.
- Quem administra (estado, prazo, vencedores): só administradores da plataforma (`is_admin`). Dono e
  administradores de clube não mexem num resultado que vale para todo mundo.

## Banco

`supabase/migrations/20261203190000_goty_account.sql`. As respostas já tinham uma linha por pessoa e categoria
(`UNIQUE (edition_year, user_id, category_id)`), sem clube: quem está em dois clubes nunca teve duas, então
nenhuma linha muda e não há duplicata a resolver.

- `private.goty_circle_ids()`: membros ativos dos meus clubes e quem eu sigo, menos bloqueios. É a regra de
  leitura de `goty_bolao_votes`, `goty_bolao_submissions` e `goty_personal_picks`.
- `profile_goty(pessoa, edição)`: perfil, palpites, confirmação e escolhas de uma pessoa; `NULL` com bloqueio.
- Escrita: só as próprias linhas, com o Bolão ou o Seu GOTY aberto.
- `goty_events` e `goty_categories` entram no realtime: o resultado aparece sem recarregar.
- `goty_events.club_id` (agora opcional), `goty_edition_role` e `update_goty_nominee_cover` ficam só para as
  versões antigas do site e do app. O código novo não os usa; podem sair numa migração futura.
- Indicados e escolhas só apontam para jogos do catálogo; um jogo personalizado de clube nunca entra.
- Testes: `tests/sql/goty-neutral.test.ts` (estranho, seguidor, colega de clube, bloqueado, ex-membro, banido).

## Site e app

- Site `/goty-2026` (`?aba=seu-goty`) e app `/goty-2026` (`?tab=seu-goty`). `/c/<slug>/goty` e
  `/goty-2026?tab=seu-goty` redirecionam. O lugar da entrada no app ainda vai ser decidido; por enquanto, o
  cartão da aba Agora do clube (site) e o selo dourado (app).
- O GOTY de uma pessoa abre por link: site `?modal=palpites&item=<id>` e
  `?aba=seu-goty&modal=goty-membro&item=<id>`; app `?pessoa=<id>` (Bolão).
- Ranking e mural têm o filtro "Meus clubes" ou "Quem eu sigo" (`gotyAudienceView`), que só aparece quando a
  pessoa tem os dois.
- Bolão: progresso ("Continuar", "Confirmar"), as 30 categorias agrupadas por seção, "Quem está palpitando"
  (vira "Ranking", no topo, depois do resultado) e a Apuração, para administradores.
- Seu GOTY: a estante da pessoa (Meu GOTY e uma vaga por categoria) e, embaixo, o mural. Uma escolha guardada
  sem capa mostra a capa do indicado quando é o mesmo jogo.
- O seletor do Seu GOTY e as capas dos indicados vêm do catálogo (o mesmo do Explorar):
  `/api/goty/search-games` (lançamentos de 2026; "Outros anos" abre os demais) e `/api/goty/resolve-covers`
  (só título exato; grava com o service role). Sem catálogo, o seletor usa a lista curada de 2026.
