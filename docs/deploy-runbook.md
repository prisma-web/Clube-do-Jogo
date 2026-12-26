# Manual do operador

Só o que uma pessoa ainda faz fora do código: contas, segredos e produção. O CI aplica as migrações e a Vercel publica o
site. O histórico dos passos já feitos está no Git, neste mesmo caminho, antes de 23/12/2026.

- O site e o app rodam em Cloudflare e Neon. Nunca apague `NEXT_PUBLIC_CF_API_URL`, `NEXT_PUBLIC_NEON_DATA_API_URL` nem as
  `EXPO_PUBLIC_` equivalentes: sem elas o site e o app voltam calados ao Supabase congelado.
- Antes de um merge com risco de dados, rode **Database backup** e confirme o job `backup (app)` verde e o arquivo novo no R2.

## Conferir: o repositório não mostra se foi feito

- [x] `BACKUP_DB_URL` aponta para o `clube-app`, host direto. Provado em 24/12/2026: o log trouxe as 110 migrações do repositório e
      `pooled: false`, e o conteúdo do dump é igual ao do `clube-app` no mesmo instante.
- [x] A restauração foi testada em 24/12/2026 com `npm run db:restore-drill`: 107 de 107 tabelas iguais em linhas e conteúdo, num banco
      vazio do Neon, com a extensão `pg_session_jwt`. As permissões voltaram iguais em Postgres descartável, com dados sintéticos. Não
      provado: as permissões no Neon de verdade e o site funcionando sobre um banco restaurado.
- [ ] Segredo do repositório `OPS_DB_BACKUP_TOKEN`: sem ele o job `backup (ops)` fica vermelho todo dia (veja **Backup e restauração**).
- [ ] Segredo do repositório `CATALOG_BACKUP_DB_URL`: sem ele o job `backup (catalog)` fica vermelho toda segunda.
- [ ] `infra/catalog-db/neon/003_announcements.sql` foi aplicado no `clube-cgdb`.
- [ ] `infra/catalog-db/neon/004_game_slugs.sql` foi aplicado no `clube-cgdb` (links legíveis dos jogos do catálogo).
- [ ] O Worker não guarda mais `POSTGREST_SERVICE_ROLE_KEY` (`npx wrangler secret list`): apague, porque ignora o RLS.
- [ ] `ops-identities.sql`, `ops-push.sql`, `email-map.json` e `report.json` saíram da máquina do corte.

### Migrações no Neon

O histórico foi criado em 23/12/2026 e cada merge aplica o que falta. Ainda opcional:

- [ ] Segredo `NEON_API_KEY` (chave restrita ao projeto) no ambiente `Production` e variables `NEON_PROJECT_ID` e
      `NEON_BRANCH_ID`: o workflow atualiza o cache de schema da Data API. Sem eles, clique em **Refresh schema cache** na
      página Data API do console do Neon depois de cada migração que mude tabela ou função.
- [ ] Segredo do repositório `NEON_DB_READONLY_URL`, de um papel só de leitura com `pg_read_all_data`: o PR mostra o plano
      contra produção.

## Até 14/01/2027: Supabase congelado

Uma vez por semana:

```sh
curl -s "$SUPABASE_URL/rest/v1/games?select=id&limit=1" -H "apikey: $SUPABASE_ANON_KEY"
```

Tem que responder `clube_frozen` (ou `clube_moved`). `permission denied` quer dizer protegido, mas sem a mensagem: rode
`freeze.sql` de novo. Uma lista de jogos, mesmo vazia, quer dizer que **não** está congelado: pare.

`freeze.sql` roda como `postgres`, só pela conexão direta, nunca pelo pooler: `psql -X -f infra/app-db/cutover/freeze.sql
"$SUPABASE_DIRECT_URL"`. Repetir é seguro. Nunca rode `unfreeze.sql`: o Neon já recebe escritas, e os dois bancos divergiriam.

Depois do corte a resposta certa é `clube_moved`. No dia 14/01/2027, faça o dump final e teste a restauração. Pausar ou apagar
o projeto pede aprovação separada do dono.

## Backup e restauração

O bucket `clubedojogo-private` (R2), os secrets e a variable `MEDIA_PRIVATE_BUCKET` (GitHub) já existem. Sem a `BACKUP_ENCRYPTION_KEY`
nenhum backup abre: confira que há uma cópia no 1Password.

| Job | O que copia | Quando | Onde fica no R2 | Segredo do GitHub (repositório) |
| --- | --- | --- | --- | --- |
| `backup (app)` | Neon `clube-app` | todo dia, 04:00 UTC | `backups/postgres/` | `BACKUP_DB_URL` |
| `backup (ops)` | D1 `OPS_DB`: logins, sessões e push | todo dia, 04:00 UTC | `backups/ops/` | `OPS_DB_BACKUP_TOKEN` |
| `backup (catalog)` | Neon `clube-cgdb` | segunda, 04:30 UTC | `backups/catalog/` | `CATALOG_BACKUP_DB_URL` |

- Cada job fica verde ou vermelho sozinho: um segredo que falta num deles não impede os outros. Tudo sai cifrado do runner, para o bucket
      privado, e nada vira artefato do GitHub.
- `OPS_DB_BACKUP_TOKEN`: token de API da Cloudflare, só com **D1 Read** na conta do Worker. Não reaproveite o token de deploy, que escreve.
      Se a conta do R2 (`MEDIA_S3_ENDPOINT`) não for a do D1, crie também a variable `CLOUDFLARE_ACCOUNT_ID`.
- `CATALOG_BACKUP_DB_URL`: host direto (sem `-pooler`) do `clube-cgdb`, com um papel só de leitura, criado por SQL como dono:
      `CREATE ROLE catalog_backup LOGIN PASSWORD '<…>'; GRANT pg_read_all_data TO catalog_backup;`.
- O catálogo é copiado uma vez por semana, porque só muda nas cargas. As fichas se refazem com `npm run catalog:load-cgdb`, mas os vínculos com
      os jogos do clube, os pedidos e a demanda não.
- Fora do backup: as imagens no R2, o estado dos Durable Objects e os segredos da Vercel, do Worker e do GitHub.
- Antes de um merge com risco de dados, rode **Database backup** (`.github/workflows/db-backup.yml`) à mão: GitHub → Actions → Database
      backup → Run workflow (marque `catalog` para levar o catálogo junto). O log mostra a chave do arquivo e os tamanhos, nunca URL, chave ou
      senha. Cada job apaga as cópias dele com mais de `BACKUP_RETENTION_DAYS` dias (sempre fica a mais nova).
- Ao lado de cada dump do Neon vai um `.access.json.enc`: o retrato das permissões, lido do próprio banco (donos, papéis, participações,
      `GRANT`s, permissões padrão, RLS e configurações; nunca senhas). Se ele falhar, o dump é salvo mesmo assim, nada antigo é apagado e o
      job fica vermelho.
- O job `app` confere o banco antes do dump. Fica vermelho, sem copiar nada, se faltar secret, ou se o banco for o Supabase
      congelado, não for o `clube-app` ou não tiver `app_migrations.history`. No log, `database` traz a migração mais nova do banco e a do
      repositório (`newestInDatabase`, `newestInRepo`), `inStep` e `pooled` (tem que ser `false`). Com `inStep: false` o dump é salvo, nada
      antigo é apagado e o workflow fica vermelho: veja se o **Database migrations** falhou ou se o secret aponta para uma cópia parada.
      Esse dump vira o mais novo: enquanto a causa não estiver clara, restaure com `--key`, não com `--latest`.
- `inStep: true` descarta o Supabase e qualquer cópia anterior à última migração. Um branch do Neon criado depois dela ainda passaria,
      até a migração seguinte.
- O job `ops` acha o banco pelo nome do `wrangler.jsonc`, lê tudo numa consulta só, sem travar o login, e compara as linhas que vieram com a
      contagem de cada tabela. Uma migração do D1 ainda não aplicada só gera aviso; uma que o repositório não conhece deixa o job vermelho.
- `npm run db:restore-backup -- --list` mostra os backups (`--source app`, `catalog` ou `ops`; `app` é o padrão), `--key <chave>` escolhe um e
      `--latest --out clube.dump` só baixa e decifra (permissão 600). Um arquivo alterado ou a chave errada param antes do
      `pg_restore`, e um `--out` que já existe fica como estava. A senha do banco vai ao `pg_dump`/`pg_restore` por um
      `PGPASSFILE` temporário, nunca na linha de comando.

### Restaurar o serviço

Para um erro recente no Neon, prefira a restauração por instante do próprio Neon. Para o D1, o Time Travel (`npx wrangler d1 time-travel`).
Nunca restaure sobre o banco vivo: crie um banco vazio e só depois aponte o serviço para ele. Use as variáveis do ensaio abaixo, menos as do Neon.

1. **Pare as escritas.** Dispare **Database backup** do que ainda existir e anote as chaves.
2. **Crie o banco vazio**, como `neondb_owner`. No mesmo projeto do Neon os papéis já existem. Num projeto novo, ligue antes a Data API no
   `neondb`: é o Neon que cria `authenticator`, `anonymous` e `authenticated`.
3. **Restaure o clube**, pelo host direto e como dono. O comando cria os papéis que faltam, carrega os dados, refaz as permissões
   e compara com o retrato. Um banco que não está vazio é recusado sem mudar nada. Se algo não ficar igual, ele lista a diferença e não muda
   permissão nenhuma (os dados e os papéis novos ficam):

   ```sh
   RESTORE_DB_URL='<url do banco vazio>' npm run db:restore-backup -- --latest
   ```

   `--access-only` mostra o que mudaria só nas permissões; com `--apply`, muda. Ele aceita um banco com dados: confira o destino antes.
   Os papéis valem para todos os bancos do projeto, então os que já existiam só mudam com `--change-roles`. `--accept-differences` aceita a lista
   que apareceu: leia antes.

   Se ele recusou por diferença, os dados já entraram: não repita o comando inteiro, que recusa um banco com dados. Continue só com as permissões,
   usando em `--key` a chave que apareceu em "Baixando". Rode primeiro sem `--apply` e confira o host e o banco:

   ```sh
   RESTORE_DB_URL='<a mesma url>' npm run db:restore-backup -- --key <chave .dump.enc> --access-only --apply
   ```

   Some `--change-roles` se a diferença for num papel que já existia e nenhum outro banco do projeto depender dele como está. Some
   `--accept-differences` se a lista que sobrou for aceitável. Um backup anterior ao retrato pede `--access-from <chave .access.json.enc>` de um mais novo.
4. **Restaure o catálogo** do mesmo jeito, com `--source catalog`. O `catalog_web` volta sem login:
   `ALTER ROLE catalog_web LOGIN PASSWORD '<…>'`, como dono. Senhas nunca estão no backup.
5. **Restaure o D1** num banco novo, em `apps/cf-api`, com o token de deploy no ambiente:

   ```sh
   npm run db:restore-backup -- --source ops --latest --out /tmp/ops.sql   # na raiz do repositório
   npx wrangler d1 create clube-do-jogo-ops-2
   npx wrangler d1 execute clube-do-jogo-ops-2 --remote --file /tmp/ops.sql
   npx wrangler d1 execute clube-do-jogo-ops-2 --remote --command "DELETE FROM auth_sessions; DELETE FROM auth_exchange_codes;
     DELETE FROM auth_oauth_states; DELETE FROM auth_email_codes;
     UPDATE push_outbox SET status = 'canceled' WHERE status IN ('pending', 'leased')"
   rm /tmp/ops.sql
   ```

   A limpeza encerra as sessões, inclusive as revogadas depois da cópia, e não repete notificações: todos entram de novo, na mesma conta.
   Troque `database_name` no `wrangler.jsonc`, num PR, e use o id novo como `D1_ID`: o backup também acha o banco por esse nome.
6. **Religue.** Data API do banco novo no console do Neon, com o JWKS do Worker; `CATALOG_DATABASE_URL` e a URL da Data API na Vercel, no Worker
   e no app; `BACKUP_DB_URL`, `CATALOG_BACKUP_DB_URL` e `NEON_DB_URL` no GitHub. Publique o Worker e o site e limpe o cache `catalog` da Vercel.
7. **Contas excluídas depois da cópia** voltam com ela: exclua de novo as de `private.deleted_accounts` do banco antigo, se ele ainda abrir.
8. **Confira:** entrar com uma conta, abrir um clube, gravar uma nota, buscar no catálogo e receber um push. Rode **Database backup**.

### Ensaio de restauração

Nunca restaure sobre o banco vivo. Com `NEON_API_KEY`, `NEON_PROJECT_ID`, `BACKUP_ENCRYPTION_KEY`, `MEDIA_S3_ENDPOINT`,
`MEDIA_PRIVATE_BUCKET`, `MEDIA_PRIVATE_ACCESS_KEY_ID` e `MEDIA_PRIVATE_SECRET_ACCESS_KEY` no ambiente, e o `neonctl`, o `psql` e o
`pg_restore` (17 ou mais novos) no `PATH`:

```sh
npm run db:restore-drill
```

O script cria um branch do Neon no instante do backup mais novo (`--key <chave>` escolhe outro), restaura num banco novo e vazio dentro
dele, refaz as permissões, compara cada tabela com a cópia do `neondb` que o branch traz e apaga o branch, também quando algo falha. Se o processo for morto, o
branch expira em 24 h. A saída só tem nomes de tabela e contagens. A janela de histórico do projeto é de 6 horas: rode logo depois
de um backup, ou use `--from-now` e aceite diferenças só nas tabelas que mudaram depois dele. A chave do Neon, restrita ao `clube-app`, e as
outras estão no vault "Clube do Jogo" do 1Password.

## Imagens de anotação no R2 (pendente)

Só depois que os membros ativos saírem da 3.8.1, que esconde anotações só com imagem.

- [ ] Na Vercel (Production), com as `MEDIA_S3_*` do passo anterior: `MEDIA_PRIVATE_BUCKET=clubedojogo-private`,
      `MEDIA_PRIVATE_ACCESS_KEY_ID` e `MEDIA_PRIVATE_SECRET_ACCESS_KEY` (as do token novo; sem elas o site usa as
      `MEDIA_S3_*`). Publique de novo: o build liga `NEXT_PUBLIC_NOTE_UPLOADS` e põe a origem do endpoint S3
      no `img-src` do CSP (as URLs assinadas apontam para ela).
- [ ] Verificação: no web e no app, anexe uma imagem a uma anotação, salve e recarregue. A imagem aparece; no
      banco, `select image_key, octet_length(image_data_url) from game_notes order by updated_at desc limit 1`
      mostra `notes/<id>/<sha256>.webp` e vazio. O console não mostra erro de CSP.
- [ ] Imagens antigas, logo depois: com as `MEDIA_*` de produção e `NOTE_IMAGES_DB_URL` (a URL do banco com
      senha, só no shell) rode `npm run media:migrate-notes` (simulação: conta e soma, sem enviar nada; repete o
      aviso da 3.8.1) e depois `npm run media:migrate-notes -- --execute --confirm-apps-updated` (sem a
      confirmação o `--execute` é recusado). Cada `UPDATE` só vale se a nota ainda tem a mesma data URL;
      `updated_at` não muda. Rodar de novo dá `updated: 0`. Confira
      `select count(*), sum(octet_length(image_data_url)) from game_notes where image_data_url is not null`:
      sobram só as ilegíveis do relatório (`reasons`). Quem ainda usa a 3.8.1 continua gravando data URL; rode o
      script de novo depois. Uma edição offline feita antes da conversão sincroniza sem conflito, porque a data URL
      e a chave dos mesmos bytes contam como a mesma imagem.

### Cache das capas na borda da Cloudflare

As capas em `clubedojogo-img.prismasoft.net` já saem do R2 com `Cache-Control: public, max-age=31536000, immutable`
(conferido em 13/12/2026), mas a resposta vem com `cf-cache-status: DYNAMIC`: a Cloudflare não guarda as imagens
na borda e cada visitante novo vai ao R2.

- [ ] Cloudflare → prismasoft.net → Caching → Cache Rules → nova regra: hostname igual a
      `clubedojogo-img.prismasoft.net`, **Eligible for cache**, Edge TTL "Use cache-control header". Depois,
      `curl -sI <uma capa> | grep cf-cache-status` deve mostrar `HIT` na segunda chamada.

## Vercel por CLI

Ninguém da equipe tem acesso ao painel.

**Comandos que se repetem.** Na Vercel, em bash, com `VERCEL_TOKEN` no ambiente e `V="npx --yes vercel@69.2.0 --token
$VERCEL_TOKEN --scope artursccs-projects"`. A versão é fixa de propósito: o `npx vercel` do repositório é a 58.4.4, que
recusa estas opções.

- gravar: `$V env add <NOME> --environment production --project clube-do-jogo --force --type config --value <valor>`. O
  `--type config` é obrigatório: sem ele a CLI para e pergunta em `NEXT_PUBLIC_NEON_DATA_API_URL`, e a opção já marcada
  troca o nome para `NEON_DATA_API_URL`, que o site não lê. Um segredo entra pela entrada padrão, com `--sensitive` no
  lugar de `--type config --value <valor>`;
- apagar: `$V env rm <NOME> --environment production --project clube-do-jogo --confirm-name <NOME>`;
- **publicar:** `$V redeploy https://clubedojogo.prismasoft.net --environment production`. Nenhuma variável vale antes
  disso. Use o domínio, nunca uma URL de deploy anotada antes: ela republica código antigo.

## Worker `apps/cf-api`

O Worker não é publicado pelo CI: publique à mão depois do merge.

**Token da Cloudflare.** Os comandos `npx wrangler` contra a produção usam um token de API próprio, só deste Worker:

- **Onde fica:** 1Password, cofre `Clube do Jogo`, item `Clube do Jogo - Cloudflare API Token (deploy cf-api)`, campo
  `credential`. Na Cloudflare ele se chama `clube-cf-api-deploy-2027-03`, no login do dono da conta
  (My Profile → API Tokens). Nenhum workflow do GitHub usa este token.
- **Vence em 23/03/2027.** Troque até 13/03/2027. O Worker publicado segue no ar depois do vencimento; só os comandos
  `wrangler` param.
- **Permissões:** na conta, Workers Scripts Edit (publicar, segredos, crons e rollback), D1 Edit (migrações e consultas) e
  Account Settings Read (o `wrangler` achar a conta); na zona `prismasoft.net`, e só nela, Workers Routes Edit (domínio
  próprio). Sem R2: as imagens e o backup têm chaves separadas.
- **Uso:** leia o valor direto para o ambiente, sem imprimir nem gravar em arquivo, e rode `unset CLOUDFLARE_API_TOKEN` no
  fim. O `CLOUDFLARE_ACCOUNT_ID` sai de `npx wrangler whoami`.

  ```sh
  item=$(op item get "Clube do Jogo - Cloudflare API Token (deploy cf-api)" --vault "Clube do Jogo" --format json | jq -r .id)
  export CLOUDFLARE_API_TOKEN="$(op read "op://Clube do Jogo/$item/credential")"
  ```

- **Troca:** crie outro com as mesmas permissões e 90 dias de validade, salve no mesmo item do 1Password e teste só com
  leitura: `npx wrangler whoami`, `npx wrangler versions list --name clube-do-jogo-api` e
  `npx wrangler d1 migrations list OPS_DB --remote`. Só então revogue o antigo e atualize aqui o nome e a data.

- [ ] **Configuração de produção.** O `wrangler.jsonc` do repositório, que é público, não traz o domínio nem o id do D1.
      Publicado com ele, o Worker liga o endereço `workers.dev` e as prévias e não declara o domínio próprio. Em
      `apps/cf-api`, com `CLOUDFLARE_ACCOUNT_ID` e `CLOUDFLARE_API_TOKEN` no ambiente e `D1_ID` copiado de
      `npx wrangler d1 list`, gere o `wrangler.prod.jsonc`, que o git ignora:

      ```sh
      node -e 'const fs=require("fs"),c=JSON.parse(fs.readFileSync("wrangler.jsonc","utf8"));
      c.d1_databases[0].database_id=process.env.D1_ID;
      Object.assign(c,{workers_dev:false,preview_urls:false,routes:[{pattern:"clubedojogo-api.prismasoft.net",custom_domain:true,zone_name:"prismasoft.net"}]});
      fs.writeFileSync("wrangler.prod.jsonc",JSON.stringify(c,null,2))'
      ```

      Todo `npx wrangler deploy` leva `--config wrangler.prod.jsonc`. Os comandos `d1`, `secret` e `rollback` acham o
      Worker e o D1 pelo nome e funcionam com qualquer das duas configurações. Gere de novo depois de um merge que mude o
      `wrangler.jsonc`, e apague o arquivo no fim.
- [ ] `npx wrangler d1 migrations list OPS_DB --remote`, e `npx wrangler d1 migrations apply OPS_DB --remote` **antes** do deploy.
      Um Worker novo com o D1 antigo repete ou perde notificações.
- [ ] `npm run deploy --workspace @clube-do-jogo/cf-api`. Anote antes a versão atual (`npx wrangler deployments list --config
      wrangler.prod.jsonc`), para voltar com `npx wrangler rollback <versão>`. Confira o JWKS, `/health` e uma linha de cron.
- [ ] O lembrete diário de votos (cron `0 22`) só vai ao ar depois da migração `20261223120000`. Confira o log das 22:00 UTC.
- [ ] **Limite de tempo na renovação da sessão.** Publique o Worker antes do merge do site e antes da versão do app que
      leva o limite. O Worker novo atende o site e os apps antigos. O contrário não vale: o site novo desiste de esperar em
      8 s e repete o pedido, e o Worker antigo encerra a sessão de quem repete um token já trocado depois de 10 s. Pelo
      mesmo motivo, para voltar atrás, reverta o site antes do Worker. Depois que a versão do app com o limite sair, não
      volte o Worker para antes desta: corrija para a frente. Não há migração do D1.

### Em alta: mover do GitHub para o Worker (pendente)

- [ ] `npx wrangler secret put TRENDING_CRON_SECRET` (o `CRON_SECRET` da Vercel). Sem a URL o cron segue pulando.
- [ ] Fora da janela entre 06:00 e 07:00 UTC, em sequência: `gh workflow disable trending.yml` e
      `npx wrangler secret put TRENDING_CRON_URL` (`https://clubedojogo.prismasoft.net/api/explore/trending`). O
      workflow roda às 07:00 UTC e o Worker às 06:00 UTC, então desligar um e ligar o outro no mesmo passo mantém
      um recálculo por dia. Confira `"result":"refreshed"` no log do Worker depois do próximo 06:00 UTC. Se falhar,
      `gh workflow enable trending.yml` e `npx wrangler secret delete TRENDING_CRON_URL`.
- [ ] Apague `push-worker.yml` agora e `trending.yml` depois da troca.

### Trocar a chave de assinatura

To rotate the signing key, put the old key's public half (its JWK without `d`) in `JWT_PREVIOUS_PUBLIC_KEY` and set a
new `JWT_SIGNING_KEY`. Copy the public half whose kid does not start with `web-`: a `web-` key there stops every sign-in.
The Worker signs its own tokens with the new key at once.
Remove `JWT_PREVIOUS_PUBLIC_KEY` once the last old access token has expired (15 minutes plus the JWKS cache hour).
Once Vercel holds a token minted with the web service key (below), a rotation does not touch it. A token minted with
`JWT_SIGNING_KEY` before that stops working when `JWT_PREVIOUS_PUBLIC_KEY` goes.

### Chave e token de serviço do site

O token vale no máximo 90 dias e nada avisa antes de vencer: sem ele, convites, compras, exportação e push respondem `503`.

Create the web service key once, and again for each revocation, from `apps/cf-api`:

```sh
umask 077
dir=$(mktemp -d)
npm run -s signing-key -- --web > "$dir/web-service-key.json"
node -e 'const k = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); delete k.d; process.stdout.write(JSON.stringify(k))' "$dir/web-service-key.json" \
  | npx wrangler secret put JWT_WEB_SERVICE_PUBLIC_KEY --config wrangler.prod.jsonc
echo "$dir/web-service-key.json"
```

Save that file in the password manager, because Cloudflare holds only the public half. Then delete it with
`rm -r "$dir"`.

Check that `curl -sS https://clubedojogo-api.prismasoft.net/.well-known/jwks.json` lists the new `web-` kid. The Data
API caches the JWKS for up to an hour, so wait that long before the first token signed with a new key.

Mint the token from the repository root with Node 22.18 or later, with the web service key in a file outside the repository:

```sh
umask 077
dir=$(mktemp -d)
# save the web service key from the password manager as $dir/web-service-key.json
node apps/cf-api/scripts/mint-service-token.mjs --key "$dir/web-service-key.json" --expires 2027-03-15 --out "$dir/service-token"
printf 'authorization: Bearer %s' "$(cat "$dir/service-token")" | curl -sS -H @- "<POSTGREST_URL>/profiles?select=id&limit=1"
# the Data API must answer one row; save $dir/service-token in Vercel as POSTGREST_SERVICE_ROLE_KEY (Production, Sensitive)
rm -r "$dir"
```

`--key -` reads the key from stdin. `--expires` is required, in UTC (`YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SSZ`), at most 90
days away. `--out` must not exist yet and is created with mode `600`. `iss` and `aud` come from `wrangler.jsonc`, or from
the file in `--config` when the Worker is deployed with another one. The script prints the issuer and the expiry, never
the key or the token.

Renew the token before it expires: mint another with the same key and a later `--expires`, replace the variable in
Vercel and redeploy the site. Both tokens work until the old one expires. Nothing warns before the expiry, so put a
reminder about ten days before the date when you mint.

To revoke a leaked token, create a new web service key as above (`wrangler secret put` replaces the public half), wait
for the JWKS cache, mint a token with the new key and replace it in Vercel. To cut access at once and accept the site's
service routes answering errors until the new token is in place, run `npx wrangler secret delete
JWT_WEB_SERVICE_PUBLIC_KEY` first. Members stay signed in either way, and the Data API may accept the leaked token
until its cached JWKS expires.

### Cache de visitantes na borda (opcional)

- [ ] No Worker, `CATALOG_ORIGIN=https://clubedojogo.prismasoft.net` e `WEB_ORIGIN` igual à origem do site. Publique o Worker antes
      de mexer na Vercel.

- [ ] Antes de ativar o cache no site, confira se `curl -s -H 'Origin: https://clubedojogo.prismasoft.net' -D - -o /dev/null
      '<URL do Worker>/v1/catalog/discover?source=recent'` responde `200` com `access-control-allow-origin` igual à
      origem do site e, na segunda chamada, `x-catalog-cache: HIT`.
- [ ] Na Vercel (Production), defina `NEXT_PUBLIC_CATALOG_EDGE_URL` com a origem do Worker em `https://host` (porta
      opcional), sem caminho, credenciais, `?`, `#` nem IPv6 literal. Qualquer outro valor, ou a variável vazia, deixa tudo
      em `/api/discover`. O valor entra no bundle e no `connect-src` do CSP no build, então só vale após novo deploy.
- [ ] Abra o Explorar numa janela anônima e confira se a aba Rede mostra `/v1/catalog/discover` no domínio do
      Worker. Com a conta logada, a mesma consulta deve ir apenas a `/api/discover`.
- [ ] Buscas com mais de 120 caracteres vão direto ao site, sem corte do texto. Erro de rede, bloqueio por
      CORS ou `5xx` da borda geram uma única tentativa no site. Se o `5xx` veio da origem, ela pode receber
      duas chamadas no total. Cancelar o pedido impede a nova tentativa.
- [ ] Para desligar, remova a variável e publique a web de novo.

### Ligar um membro que não consegue entrar

**Ligar um membro depois do corte:** siga os passos para cada `user_id` pendente de `needsGoogleEmail` que informar o
Gmail, em `apps/cf-api`. Use o endereço em minúsculas, sem o trecho `+...` e com os mesmos pontos que a conta Google
mostra, porque a comparação é exata.

- [ ] Antes de gravar, confirme que o pedido é da própria pessoa, pelo e-mail já cadastrado ou por outro canal conhecido.
      Quem controlar esse Gmail entra na conta dela.
- [ ] Confira se alguma linha já tem esse e-mail: `npx wrangler d1 execute OPS_DB --remote --json --command "SELECT
      user_id, google_sub IS NOT NULL AS linked FROM auth_identities WHERE email_norm = '<gmail normalizado>'"`. Com
      `"results": []`, siga para o próximo item. Se vier uma linha, compare o `user_id` dela com o do membro:
      - Mesmo `user_id` e `linked` 0: o Gmail já foi gravado. Pule o próximo item.
      - Mesmo `user_id` e `linked` 1: a conta já está ligada a esse Gmail. Não há nada a gravar.
      - Outro `user_id` e `linked` 0: o Gmail está no seed como de outro membro. Pare e confira com a pessoa se o
        endereço está certo ou se ela tem duas contas.
      - Outro `user_id` e `linked` 1: alguém já entrou com esse Gmail, em uma conta nova ou na de outro membro. Pare: o
        reparo é manual e não está neste roteiro.
- [ ] Grave o Gmail: `npx wrangler d1 execute OPS_DB --remote --json --command "UPDATE auth_identities SET email_norm =
      '<gmail normalizado>' WHERE user_id = '<id>' AND google_sub IS NULL AND legacy_link_allowed = 1 RETURNING user_id"`.
      Confirme que `results` traz exatamente uma linha, com o `user_id` esperado. Com `"results": []` nada mudou: o
      `user_id` está errado, não foi exportado ou já está ligado a uma conta Google.
- [ ] Peça para a pessoa entrar com "Continuar com Google" e confirme que ela vê os clubes e o diário de antes.

## Capas personalizadas em arquivo (`20261223150000_custom_game_cover_files.sql`)

Uma capa de jogo personalizado ia inteira, em base64, dentro de `games.image_url`, e viajava em toda leitura do jogo
(num ranking de 64 jogos, uma única capa era 70% da resposta). A migração só passa a aceitar também um link
`…/games/<id do jogo>/<sha256>.<ext>`, que apenas o serviço grava (`link_custom_game_cover`). Nenhuma linha muda na
migração. O site e os apps instalados seguem enviando a capa em base64; o workflow **Custom covers** a move para o R2
uma vez por dia (07:23 UTC), com os mesmos bytes, e só troca o texto se ele não mudou nesse meio-tempo.

- [ ] Backup antes do merge: a primeira execução do workflow troca o texto das capas atuais.
- [ ] Depois do deploy e do `db-migrations.yml`, recarregue o cache da Data API e rode o workflow **Custom covers** à
      mão. Ele termina com `HTTP 200 {"moved":N,"skipped":0}`; `skipped` é capa que não é PNG, JPEG ou WebP válido, que
      fica como está, ou capa trocada durante o envio, que vai na execução seguinte. Rodado antes da migração, ele falha sem mudar nada.
- [ ] Confira: `select count(*) from games where custom_club_id is not null and image_url like 'data:%'` volta 0.
- [ ] O arquivo é público para quem tem o endereço (o hash do conteúdo), como a foto do clube; a lista de jogos do clube
      continua só para membros. Trocar ou remover a capa, ou excluir o jogo, não apaga o arquivo antigo do R2.

## Links legíveis (`20261225050000_readable_links.sql`, `20261225050100_cgdb_game_slugs.sql`)

- O CI aplica as duas migrações no `clube-app`: `slug` em `profiles`, `game_lists` e `games` (só jogos do clube recebem
  slug lá), a tabela `link_slug_history` e o RPC `resolve_link`. Perfis e listas existentes ganham slug na própria migração.
  O slug antigo de um perfil redireciona por 30 dias e depois fica livre; listas e jogos guardam o antigo para sempre.
- O `clube-cgdb` não recebe migração do CI. Depois do merge, aplique à mão, como dono e pelo host direto:
  `psql "$TARGET_DATABASE_URL" -X -1 -v ON_ERROR_STOP=1 -f infra/catalog-db/neon/004_game_slugs.sql`. O arquivo é
  idempotente e dá slug a todos os jogos publicados (o mais antigo no catálogo fica com o nome limpo e, entre os que
  entraram juntos, o lançamento mais antigo; depois vêm o ano e `-2`, `-3`). O CI aplica o espelho só na cópia `cgdb` do
  `clube-app`.
- Antes disso, e enquanto alguma das migrações não chegou, o site continua aceitando e gerando os links com UUID.
- Confira: `select count(*) from cgdb.published_games where slug is null` volta 0 no `clube-cgdb`, e
  `curl -sI <site>/jogos/<uuid de um jogo>` responde `308` com `location: /jogos/<slug>`.

## Catálogo

Mudança no schema `cgdb` vai à mão para o `clube-cgdb`, como dono e pelo host direto: `psql "$TARGET_DATABASE_URL" -v
ON_ERROR_STOP=1 -f infra/catalog-db/neon/<arquivo>.sql`.

### Descobrir anúncios

Cadência: toda semana e logo depois de cada grande apresentação (Game Awards, Summer Game Fest, Nintendo Direct,
State of Play, Xbox Showcase, Gamescom). Com o batch parado:

```sh
D=.local/catalog-mvp
npm run catalog:announcements -- discover --days 30 --dir $D            # confira admittedTitles e skipped
npm run catalog:announcements -- discover --days 30 --dir $D --execute
CATALOG_SKIP_GALLERY=1 CATALOG_LOCAL_DIR=$D node --max-old-space-size=512 scripts/catalog-mvp/build.mjs collect --limit 20   # até requests/ esvaziar
npm run catalog:announcements -- created --dir $D --execute
npm run catalog:announcements -- backfill --dir $D --execute
CATALOG_LOCAL_DIR=$D node --max-old-space-size=512 scripts/catalog-mvp/build.mjs refresh --upcoming --limit 400
node scripts/catalog-mvp/synopsis-i18n.mjs generate --dir $D --language pt-BR --ids-file <ids novos.json> --limit 50 --budget-usd 1 --execute
npm run catalog:announcements -- report --dir $D
```

### Publicar uma versão

- [ ] Mídia das fichas novas: `npm run catalog:publish-media -- --execute` com as `MEDIA_*` de produção.
- [ ] `npm run catalog:load-cgdb -- --dir <.local/catalog-mvp>` com `CGDB_DATABASE_URL` do dono do `clube-cgdb`:
      simulação. Confira `announced`, `awaitingRelease` e `problems: 0`; depois `--execute`. As fichas que mudaram
      sobem de revisão, então a carga as regrava.
- [ ] No site: `/api/discover?source=announced` responde 200 com `items[].announcement`; Futuros termina pelos
      anunciados sem data.
- [ ] `CATALOG_DATABASE_URL='<url do site>' npm run catalog:check-cgdb -- --game <id do CGDB>` sai com 0.

- [ ] Cache do catálogo com conta. O site guarda as páginas de jogos sem texto de busca e as linhas de `games` delas no
      cache de dados da Vercel, com a etiqueta `catalog`, e o deploy não o limpa. Depois de `catalog:link-production` (com ou sem `--revert`), de
      `catalog:release-dates --execute` ou de restaurar o banco do clube ou o `clube-cgdb`, rode
      `npx vercel cache dangerously-delete --tag catalog` no projeto do site. Sem isso, um membro pode ver ali a linha antiga por
      até 7 dias, e o voto num jogo que não existe mais no banco falha.

### Login do site no `clube-cgdb`

Só para recriar o projeto, o papel ou as permissões. A cópia do catálogo que ficou no Supabase está velha: nunca a carregue
no `clube-cgdb`. Aplique o schema como dono, pelo host direto (não o `-pooler`), numa transação só:

```sh
(cd infra/catalog-db/neon && psql "$TARGET_DATABASE_URL" -X -1 -v ON_ERROR_STOP=1 \
  -f 001_cgdb_schema.sql -f 002_search_and_sort_indexes.sql -f 003_announcements.sql)
```

1. Create the Neon project `clube-cgdb` (`aws-sa-east-1`, Postgres 17, scale to zero after 5 minutes). Create the
   login role `catalog_web` with SQL on the owner connection, never in the Neon console or API: Neon makes every role
   created there a member of `neon_superuser`, which reads and writes every table regardless of the grants below.

   ```sql
   CREATE ROLE catalog_web LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT
     CONNECTION LIMIT 40 PASSWORD '<at least 60 bits of entropy>';
   ```

   If the schema files ran first, `catalog_web` already exists as `NOLOGIN`: give it the login with
   `ALTER ROLE catalog_web LOGIN PASSWORD '<…>';` instead. If a role was already made in the Neon console, delete it in
   the console and recreate it with the SQL above on the owner connection (the console assigns `neon_superuser`,
   `BYPASSRLS` and `REPLICATION` under `cloud_admin`, which the owner role cannot alter or revoke). `001_cgdb_schema.sql`
   refuses while `catalog_web` is `SUPERUSER`, `REPLICATION` or `BYPASSRLS`, or belongs to any role
   but `catalog_app`; it resets `CREATEDB`, `CREATEROLE`, `NOINHERIT` and the connection limit, grants it `catalog_app`
   and sets its `search_path` (`cgdb, extensions`), `statement_timeout` (5 s) and `idle_in_transaction_session_timeout`
   (10 s).

   `catalog_web` then reads `catalog_index`, `published_games`, `external_game_ids`, `catalog_jobs` and
   `catalog_demand`, and writes only `INSERT (game_id)` on `catalog_jobs`, `INSERT` on `catalog_demand` and
   `UPDATE (demand)` on `catalog_index`. It also reads four columns of `production_game_links`, which give signed-out
   visitors the club's ids for the old games. Every other `cgdb` table, column and write answers `42501`.
2. Apply the schema files, then copy the rows from the current `clube-cgdb`, both URLs as the owner on the direct host,
   with `pg_dump` 17 or newer. First stop catalog loads, `catalog:link-production`, `catalog:release-dates` and
   `map-catalog`. The site keeps writing requests for games (`catalog_jobs`, `catalog_demand`, `catalog_index.demand`)
   to the old database until step 3 is live, and those written after the dump are lost: do both in a quiet hour. Rows
   that already exist in the new database make the copy fail and roll back; nothing is ever emptied.

   ```sh
   DUMP="$(mktemp)"
   pg_dump "$CURRENT_CGDB_URL" --data-only --schema=cgdb -f "$DUMP" &&
     psql "$TARGET_DATABASE_URL" -X -1 -v ON_ERROR_STOP=1 -f "$DUMP" &&
     psql "$TARGET_DATABASE_URL" -X -c 'ANALYZE'
   rm -f "$DUMP"
   ```

   If `clube-cgdb` is gone, restore the weekly backup ("Restaurar o serviço") or use Neon's own restore, within the
   project's history window. `npm run catalog:load-cgdb` alone rebuilds only `catalog_index`, `published_games` and
   `external_game_ids`, without the club's links.
3. Point `CATALOG_DATABASE_URL` in Vercel at `catalog_web` on the `clube-cgdb` pooler host
   (`ep-…-pooler.<region>.aws.neon.tech`, `sslmode=verify-full`) and redeploy.

   The Neon pooler rejects the `-c role=catalog_app` startup option that `apps/web/src/lib/catalog-pool.ts` sends
   elsewhere (`08P01 unsupported startup parameter in options: role`). On that host the site sends no `options` and
   keeps the session as `catalog_web`: its grants come from `INHERIT` membership in `catalog_app`, and its
   `search_path` and `statement_timeout` from the role settings above. `statement_timeout` (5 s) still travels in
   the startup packet, which the pooler accepts. The site refuses any other login on the pooler host before
   connecting, so the owner never serves the catalog there. The host is the one `pg` resolves from the URL, a
   `?host=` parameter included; Supabase, local and direct Neon hosts keep the role option.

   After the redeploy, a catalog search answers, and `SELECT current_user, session_user, current_setting('search_path')`
   through the pooler as `catalog_web` returns `catalog_web`, `catalog_web`, `cgdb, extensions`.
4. Before Cloudflare mode goes on, a target created before that grant existed needs it once, as the owner:

   ```sql
   GRANT SELECT (catalog_id, game_id, previous_game, reverted_at) ON cgdb.production_game_links TO catalog_app;
   ```

   Without it signed-out catalog pages answer `503`, and `npm run catalog:check-cgdb` fails until it is granted.
   The links must also be the ones members use. Both queries return the same row, the first on the club's database and
   the second on `clube-cgdb`:

   ```sql
   SELECT count(*), md5(string_agg(catalog_id || '>' || game_id, ',' ORDER BY catalog_id))
   FROM public.catalog_game_links WHERE catalog_id <> game_id;

   SELECT count(*), md5(string_agg(catalog_id || '>' || game_id, ',' ORDER BY catalog_id))
   FROM cgdb.production_game_links WHERE reverted_at IS NULL AND catalog_id <> game_id;
   ```

   `apps/operations-worker/src/map-catalog.ts` writes both sides of a new link: the club's first, then, once that is
   committed, `clube-cgdb`'s. It refuses a pair that either side already maps elsewhere and, run again, completes a
   missing half.

### Pedidos dos clubes

`npm run custom-games:export` (`--production` pede a chave de serviço) e abra `/mvp/requests`. Para trocar um jogo personalizado
pelo oficial, abra `/jogos/<id oficial>` uma vez, rode `npm run custom-games:merge -- --custom <id> --official <id>` e repita
com `--execute`.

### Retirar uma imagem por direitos

`takedown.ts OBJECT_KEY REASON` apenas mostra preview; `--apply` retira referências versionadas,
atualiza a projeção no app via `APP_DATABASE_URL`, remove o objeto e invalida CDN. Declare
`CATALOG_CDN_MODE=none` somente sem CDN; caso contrário, configure webhook HTTPS autenticado com
`CATALOG_CDN_PURGE_URL`/`CATALOG_CDN_PURGE_TOKEN`. O receptor aceita `{urls:[...]}` e só deve responder
2xx após concluir a invalidação. É um contrato de integração, não um adapter Cloudflare já homologado.
Falhas deixam auditoria e permitem repetir o mesmo comando; uma retirada ativa impede novo upload
ou publicação daquele objeto. Downloads já salvos por terceiros não podem ser revogados.
Falhas deixam auditoria e permitem repetir o mesmo comando; uma retirada ativa impede novo upload
ou publicação daquele objeto. Downloads já salvos por terceiros não podem ser revogados.

## Desligar o tema do perfil

No Neon `clube-app`, sem deploy; `true` religa com as escolhas de cada um:

```sql
UPDATE public.platform_settings SET profile_themes = false;
```

## Suporte

- Atenda só pedidos vindos do e-mail da própria conta. Mudar dado real pede o acordo de um segundo sócio.
- **O código não chega:** veja entrega, cota e supressão no Resend. Nunca diga se um endereço tem conta.
- **Google não entra:** leia `auth_identities` e indique o código por e-mail. Juntar contas pede procedimento escrito e dois sócios.
- **Trocar o e-mail:** confirme pelos dois endereços, confira que o novo não tem conta e edite o D1. A pessoa não deve entrar com
  o novo antes disso.
- **Apagar a conta:** a pessoa apaga pelo site ou pelo app. Sem acesso ao e-mail, não apague. À mão, só com backup e nunca o
  dono de um clube.
