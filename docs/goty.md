# GOTY 2026 com vários clubes

O GOTY 2026 (Bolão do The Game Awards, Seu GOTY e o mural) chegou pela `master` (PRs #4, #7 e #10) e
está em produção desde 23/11/2026, com a comunidade única de então. Esta nota registra como ele entra no
modelo de clubes desta branch.

## Decisão

- **O GOTY 2026 é do clube legado** (`00000000-0000-4000-8000-000000000001`, "Clube do Jogo"). Na
  migração para clubes, todo perfil existente vira membro desse clube, então quem participa hoje continua
  participando, com os mesmos palpites e escolhas. Nenhuma linha muda.
- **Só membros ativos do clube veem e participam.** Antes, qualquer conta logada lia tudo; com cadastro
  aberto e vários clubes, isso exporia palpites e escolhas da comunidade a estranhos. Quem não é membro
  não vê nem quem participou. Contas criadas depois do deploy só entram se forem convidadas ao clube
  legado.
- **Quem administra:** os administradores da plataforma (`is_admin`, como antes) e o dono e os
  administradores do clube. Hoje são as mesmas pessoas (os papéis do clube legado vêm de `user_roles`).
- **GOTY por clube fica para depois.** O banco já tem `goty_events.club_id`; abrir uma edição para outro
  clube (ou uma edição sem clube) é decisão de produto, não desta entrega.

## Banco

`supabase/migrations/20261130080000_goty_neutral_multi_club.sql`, sobre as duas migrações da `master`
que produção já rodou (`20261123180000_goty_2026_experience`, `20261123200000_neutral_vote_choice`,
mantidas byte a byte):

- `goty_events.club_id` (NOT NULL, FK `clubs`), preenchido com o clube legado.
- Leitura e escrita das sete tabelas `goty_*` exigem `club_role` no clube da edição (sessão garantida,
  membro ativo, clube não arquivado). As regras antigas continuam: só as próprias linhas, Bolão dentro do
  prazo, Seu GOTY aberto.
- `set_goty_event_settings` e `set_goty_category_winner`: `is_admin` ou dono/admin do clube.
  `update_goty_nominee_cover`: qualquer membro (só preenche colunas vazias, como antes).
- Indicados e escolhas só apontam para jogos do catálogo; um jogo personalizado de clube nunca entra.
- Grants explícitos, `anon` e `PUBLIC` sem acesso às funções, e a política `session_assurance` nas sete
  tabelas.

## App

- Web: `/c/<slug>/goty` (aba Clube), com Bolão (Palpites, Ranking, Apuração para administradores) e Seu
  GOTY (Suas escolhas, Mural do clube). Na página do clube, um cartão "GOTY 2026" aparece só no clube que
  tem edição. O endereço do lançamento, `/goty-2026` (`?tab=seu-goty`), abre o GOTY do clube legado para
  os membros e leva os demais a `/clubes`.
- O seletor do Seu GOTY e as capas dos indicados vêm do catálogo do clube (o mesmo do Explorar), não mais
  da IGDB direto: `/api/goty/search-games` (lançamentos de 2026; "Outros anos" abre os demais) e
  `/api/goty/resolve-covers` (só título exato). Sem catálogo, o seletor usa a lista curada de 2026.
- O app mobile não tinha GOTY na `master` e continua sem.
