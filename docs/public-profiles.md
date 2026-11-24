# Perfis públicos

Decisão de produto (24/11/2026): o perfil é uma entidade da própria pessoa, da faceta pessoal e social do
app (diário, backlog, seguir), separada dos clubes. Como no Discord, em que os servidores são privados e o
perfil é o mesmo para todo mundo: aqui os clubes são privados e o perfil é igual para qualquer leitor.

## O que cada leitor vê

| Dado | Sem conta | Com conta, não segue | Seguidor | Membro de um clube em comum | A própria pessoa |
|---|---|---|---|---|---|
| Nome, avatar, bio, favoritos de destaque, fundo (vitrine) | sim | sim | sim | sim | sim |
| Registros, resenhas e listas públicos | sim | sim | sim | sim | sim |
| Registros e listas "Seguidores" | não | não | sim | só se seguir | sim |
| Registros e listas privados | não | não | não | não | sim |
| Seguidores e seguindo | sim | sim | sim | sim | sim |
| Biblioteca (jogos, status, consoles, favoritos comuns) | não | não | não | se a biblioteca for "Meus clubes" | sim |
| Clubes da pessoa, ciclos, votos, conversas, jogos personalizados de clube | não | não | não | só os do clube em comum, dentro do clube | sim |

Bloqueios continuam escondendo os registros e as listas de cada lado e impedem seguir.

## Como o banco garante

- `public_profile(id)` devolve o cartão e o fundo de uma conta pelo id. A tabela `profiles` não fica aberta
  (nem para `anon`), então as contas não podem ser listadas; e-mail e cargos continuam privados.
- `anon` lê os jogos do catálogo, os registros e as listas públicos e os favoritos da vitrine por políticas
  de RLS que só expõem esse recorte (`supabase/migrations/20261130060000_public_profiles.sql`).
- `profile_stats` e `follow_counts` contam só o que o leitor lê; `profile_follows` lista seguidores e seguindo.
- A prévia "Ver como os outros veem" usa `profile_preview_*`, que leem só as próprias linhas e aplicam a mesma
  regra do RLS para a audiência escolhida (Qualquer pessoa ou Um seguidor).
- Testes: `tests/sql/profile-audience.test.ts` (sem conta, estranho, seguidor, membro e dono).

## No app

- Sem conta, perfis, subpáginas do perfil, listas, Explorar e páginas de jogo abrem em `PublicChrome`;
  clubes, diário, anotações e conta pedem entrada. Ações (seguir, registrar, listas) levam a
  `/entrar?next=<página>` e voltam.
