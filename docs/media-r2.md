# Imagens no Cloudflare R2

Decisão de 24/11/2026: todas as imagens públicas ficam num bucket S3-compatível, o Cloudflare R2 (saída
gratuita). O banco guarda só URLs. Este documento descreve o código; os passos de conta e DNS estão em
[r2-e-dominio.md](r2-e-dominio.md) e os de deploy em [deploy-runbook.md](deploy-runbook.md) ("Backup
e restauração").

## Configuração

| Variável | Exemplo | Uso |
|---|---|---|
| `MEDIA_S3_ENDPOINT` | `https://<conta>.r2.cloudflarestorage.com` | API S3 (só servidor e scripts) |
| `MEDIA_S3_REGION` | `auto` | `local` no Supabase local |
| `MEDIA_S3_ACCESS_KEY_ID`, `MEDIA_S3_SECRET_ACCESS_KEY` | | chave com escopo só no bucket |
| `MEDIA_PUBLIC_BUCKET` | `clubedojogo-public` | |
| `MEDIA_PUBLIC_URL` | `https://clubedojogo-img.<domínio>` | origem pública; entra no CSP e em `images.remotePatterns` |
| `CATALOG_MEDIA_PUBLIC_URL` | (vazia) | padrão `MEDIA_PUBLIC_URL/catalog` |
| `MEDIA_PRIVATE_BUCKET` | `clubedojogo-private` | bucket sem acesso público: imagens de anotação e backups |
| `MEDIA_PRIVATE_ACCESS_KEY_ID`, `MEDIA_PRIVATE_SECRET_ACCESS_KEY` | | opcionais; sem elas valem as `MEDIA_S3_*` |

Sem qualquer uma das cinco primeiras, o envio de arquivos fica desligado: avatares continuam como
links e fotos de clube como data URL (o comportamento anterior, e o do `next dev` local). O build lê a
configuração (`next.config.ts` define `NEXT_PUBLIC_MEDIA_UPLOADS`), então as variáveis precisam existir
antes do build.

**Ordem de ativação.** O backup diário só usa secrets do GitHub Actions e pode ligar a qualquer hora. Já
`MEDIA_PRIVATE_BUCKET` na Vercel e `media:migrate-notes --execute` esperam os membros ativos saírem do APK 3.8.1:
ele não conhece `image_key`, então some com as notas só de imagem guardadas como chave e mostra as outras sem a
imagem. Passo a passo no runbook ("Backup e restauração" e "Imagens de anotação no R2").

O bucket privado usa `MEDIA_S3_ENDPOINT` e `MEDIA_S3_REGION` e não depende de `MEDIA_PUBLIC_*`. Sem
`MEDIA_PRIVATE_BUCKET` (ou sem endpoint e chaves), as rotas de anotação respondem 404 e as imagens continuam como
data URL no banco. Com ele, o build define `NEXT_PUBLIC_NOTE_UPLOADS=1` e acrescenta a origem do endpoint ao
`img-src` do CSP, porque as URLs assinadas apontam para ela. Ele nunca pode ser o bucket público.

## Chaves no bucket

Todas por conteúdo (SHA-256 do arquivo gravado), nunca sobrescritas, com
`Cache-Control: public, max-age=31536000, immutable`:

| Chave | Quem grava |
|---|---|
| `catalog/covers/<sha256>.webp` | capas e capas de edição: `scripts/catalog-mvp/publish-media.mjs` |
| `catalog/screenshots/<sha256>.webp` | galeria: o mesmo script |
| `catalog/covers/<sha256>.w200.webp`, `.w400.webp` e `catalog/screenshots/<sha256>.w640.webp`, `.w960.webp` | variantes (veja abaixo): `publish-media.mjs` e `scripts/media/catalog-variants.mjs` |
| `avatars/<id da conta>/<sha256>.<webp\|jpg\|png>` | `POST /api/media/avatar` e `scripts/media/migrate-avatars.mjs` |
| `avatars/<id da conta>/<sha256>.w160.webp`, `.w320.webp` | variantes do avatar: os mesmos dois e `scripts/media/catalog-variants.mjs` |
| `clubs/<id do clube>/<sha256>.<webp\|jpg\|png>` | `POST /api/clubs/<id>/picture` |
| `games/<id do jogo>/<sha256>.<webp\|jpg\|png>` | capa de jogo personalizado: `POST /api/media/custom-covers`, a cada 6 horas pelo workflow **Custom covers** |

No bucket privado, com `Cache-Control: private, max-age=31536000, immutable`:

| Chave | Quem grava |
|---|---|
| `notes/<id da conta>/<sha256>.<webp\|jpg\|png\|gif>` | `POST /api/media/note` e `scripts/media/migrate-note-images.mjs` |
| `backups/postgres/<AAAA-MM-DD>/clube-<AAAAMMDDTHHMMSSZ>.dump.enc` | `.github/workflows/db-backup.yml` |

Trocar uma imagem cria outra chave; a antiga fica no bucket (a limpeza é um próximo passo).

## Variantes das imagens do catálogo e dos avatares

| Original | Variantes | Limitada por |
|---|---|---|
| capa (até 600 px) | `.w200.webp`, `.w400.webp` | largura |
| captura de tela (até 1280 px) | `.w640.webp`, `.w960.webp` | largura |
| avatar enviado (até 512 px; WebP, JPEG ou PNG) | `.w160.webp`, `.w320.webp` | lado menor, porque a tela o recorta em quadrado |

Ficam ao lado do original, mantêm a proporção, nunca ampliam (WebP, qualidade 78) e o original não muda.
`catalogVariantUrl` (`packages/domain/src/catalog-cover.ts`) reescreve só essas chaves (hash de 64 hex minúsculos),
preservando `?ar=` e o fragmento. Qualquer outra URL passa intacta, inclusive um avatar que é link externo, e aplicar
duas vezes não muda o resultado. `makeVariant` (`apps/web/src/lib/media-variants.ts`) gera todas.

O site e o app usam as variantes por padrão, em toda capa e captura de tela do catálogo, inclusive no herói:

- Site: `CatalogImage` (`components/catalog-image.tsx`) e `GameCover` escrevem um `srcset` com as variantes e o
  original. Quem usa informa em `sizes` a largura real na tela. Imagem `lazy` ganha `auto` na
  frente, e o navegador que não conhece `auto` usa a largura informada. Imagem `eager` depende só dela.
- App: `useCatalogSource(url, largura)` (`ui/catalog-image.ts`) escolhe pela largura em dp e pela densidade. Um
  prefetch usa `catalogSource` com a mesma largura da tela, senão a imagem é baixada duas vezes.
- Em telefone com densidade de 2,5 ou mais, uma capa de até 200 px de largura usa a de 400, no máximo 2 pixels por
  ponto (`phoneGrid` no `Poster` do site; `coverVariantWidth` no app). A miniatura de 72 px da votação usa a de 200.
- No mesmo tipo de telefone, a captura de tela da galeria e do ciclo para em 960 px (`PHONE_SHOT_SIZES` no
  `sizes` do site; `catalogImageFor` no app). A foto aberta em tela cheia usa sempre o original.
- Se a variante falhar ao carregar, a imagem volta ao original uma vez.

`NEXT_PUBLIC_CATALOG_VARIANTS=0` (site) e `EXPO_PUBLIC_CATALOG_VARIANTS=0` (app) desligam tudo no próximo build.
`catalog:publish-media --execute` grava as variantes de cada imagem nova e `POST /api/media/avatar`, as do avatar
enviado (se falhar, a foto é salva sem elas); `npm run media:catalog-variants` conta as
que faltam sem gravar, e com `-- --execute` cria só essas (`--limit N`, `--concurrency`, padrão 4).

## Código

- `apps/web/src/lib/media-config.ts`: lê e valida as variáveis (http só em loopback), origem do catálogo
  e origens para o CSP. Puro, usado pelo `next.config.ts`, pelo servidor e pelos scripts.
- `apps/web/src/lib/media-s3.ts`: cliente S3 mínimo sobre `aws4fetch` (assinatura SigV4): `put`
  (com `x-amz-content-sha256`, que o R2 confere), `head`, `delete` e `presign` (GET/PUT, até 7 dias).
  URLs path-style, aceitas pelo R2 e pelo Supabase Storage.
- `packages/domain/src/media-image.ts`: regras e verificação pelo conteúdo, não pelo `Content-Type`:
  tipo pelos bytes iniciais (WebP, JPEG, PNG) e dimensões pelo cabeçalho, sem decodificar.
  Avatar: até 512 px e 200 KB. Foto de clube: até 1280 px e 435 KB (as mesmas da data URL de antes).
- `apps/web/src/lib/media.ts` (só servidor): `storePicture` verifica, faz `HEAD` e grava se faltar.
- Rotas: `/api/media/avatar` (conta logada; devolve `{ url }`, que o editor salva em `avatar_url` como
  um link digitado, então `avatar_crop` continua igual) e `/api/clubs/<id>/picture` (dono ou admin,
  conferido antes de gravar; registra com `set_club_picture_url`). Usam o limite de requisições das
  anotações. Sem o bucket, respondem 404.
- `apps/web/src/lib/media-upload.ts` (navegador): comprime para WebP num canvas (o mesmo codificador
  das imagens de anotação) até caber na regra e envia os bytes.
- Banco: `20261130090000_club_picture_files.sql` (`club_pictures.image_url`). Avatares não precisaram
  de migração.

### Imagens de anotação (bucket privado)

- `game_notes.image_key` e `cycle_note_snapshots.image_key` (`20261214020000_note_image_keys.sql`): a chave só
  vale na pasta do autor (`notes/<user_id>/`), com o formato acima, e nunca junto de `image_data_url`. O
  fechamento de ciclo copia a chave. Quando um app antigo grava uma data URL numa nota com chave, a chave sai.
- `POST /api/media/note` (conta logada; bytes da imagem): confere tipo pelos bytes, até 1.600 px e 1.125 KB
  (GIF até 1 MB, qualquer tamanho), grava por SHA-256 com `HEAD` antes e responde `{ key, url }`.
- `POST /api/notes/image-urls` (`{ keys }`, até 100): só chaves da própria conta (anotações e snapshots são
  privados por RLS); chave de outra conta dá 403, chave malformada 400. Responde `{ urls, expiresAt }` com
  `Cache-Control: private, no-store`. Cada URL é assinada no início da hora corrente e vale 2 horas, então
  dentro da hora a mesma imagem tem a mesma URL e o navegador reaproveita o arquivo.
- Ao salvar, web (`use-game-notes.ts`) e app (`notes-sync.ts`, ao enviar a fila) passam a data URL por
  `offloadNoteImage` (`packages/data/src/media.ts`): envia os bytes e troca por `imageKey`. Se o envio
  falhar (sem bucket, offline, erro), a nota segue com a data URL de antes. As telas resolvem as chaves com
  `useNoteImageUrls` (`packages/client`), que relê a cada 30 minutos.
- Antes da migração chegar ao banco, uma edição de texto que mande `image_key: null` e receba `PGRST204`
  repete sem a coluna (`writeNoteImageColumns`).

## Scripts

- `npm run catalog:publish-media [-- --execute]`: publica a mídia do CGDB (`.local/catalog-mvp`).
  Simulação por padrão; `--concurrency`, `--limit`, `--local`. Relata arquivos, bytes, já presentes e
  enviados, e grava `.local/catalog-mvp/media-publish/manifest.json` (jogo → chaves), a tabela que a
  release usa para reescrever as URLs `/api/local-catalog/...`.
- `npm run media:migrate-avatars [-- --execute]`: copia avatares externos para o bucket e imprime os
  `UPDATE`s protegidos pelo link antigo. Simulação por padrão. Passo do dia do deploy (runbook).
- `npm run media:migrate-notes [-- --execute --confirm-apps-updated]`: move as data URLs de `game_notes` e
  `cycle_note_snapshots` para o bucket privado e grava `image_key` com `image_data_url = NULL`, só se a linha ainda
  tem a mesma data URL. Lê o banco por `NOTE_IMAGES_DB_URL` (ou `SUPABASE_DB_URL`); `--local` usa o stack local.
  Simulação por padrão; idempotente. `--execute` exige `--confirm-apps-updated` (fora do `--local`), porque o app
  3.8.1 não mostra notas só com chave; `--help` explica.
- `npm run db:backup` e `npm run db:restore-backup`: o backup diário (`scripts/backup/`). `pg_dump -Fc
  --no-owner --no-acl` de `BACKUP_DB_URL`, cifrado com AES-256-GCM (chave derivada de `BACKUP_ENCRYPTION_KEY`
  por scrypt, sal e IV aleatórios, cabeçalho `CDJBAK01` autenticado), enviado ao bucket privado e podado depois
  de `BACKUP_RETENTION_DAYS` (30). A restauração confere a autenticação antes de entregar o arquivo ao
  `pg_restore`. Antes do dump, o script confere que o banco é o Neon `clube-app` vivo
  (`scripts/backup/identity.mjs`). Passo a passo no runbook ("Backup e restauração" e "Imagens de anotação no R2").

## Testar localmente

O Supabase local faz o papel do R2: o Storage tem endpoint S3 em `http://127.0.0.1:54381/storage/v1/s3`
(chaves fixas do CLI, em `infra/media/local-storage.mjs`). O `infra/local-supabase/service.mjs` sobe o
`storage-api` desde 24/11/2026; num stack iniciado antes disso, ele só aparece depois de reiniciar o
Supabase local.

- `npm run test:media-storage`: put, head, leitura pública, URLs assinadas e delete no Storage local.
- `npm run test:avatar-migration`: a migração de avatares com links servidos por um servidor de teste.
- `npm run catalog:publish-media -- --local --execute`: publica o catálogo local no bucket
  `clubedojogo-public` do Storage local. Em 24/11/2026: 7.513 arquivos, 396,5 MB, 25 s; a segunda rodada
  envia 0.
- A prévia no celular (`docs/local-phone-preview.md`) liga o envio de fotos quando o Storage local está
  rodando, com as imagens servidas pelo endereço do Supabase na tailnet.
- Testes de unidade: `tests/api/media.test.ts` (configuração, leitura de tipo e tamanho, assinatura) e
  `tests/sql/club-picture-files.test.ts`.
- Anotações e backup: `tests/api/note-media.test.ts` e `note-media-off.test.ts` (rotas), `tests/data/note-image-keys.test.ts`,
  `npm run test:backup` (cifra, poda, cliente S3) e, num Postgres descartável,
  `npm run test:sql -- tests/sql/note-image-keys.test.ts tests/sql/note-image-migration.test.ts tests/sql/db-backup.test.ts`
  (o último faz `pg_dump`, cifra, envia a um S3 falso, baixa, decifra e restaura com `pg_restore`; precisa de
  `pg_dump` e `pg_restore` 17 ou mais no `PATH`).

O Storage local não confere `x-amz-content-sha256`; o R2 confere.

## Fora do escopo por enquanto

- Imagens da conversa do clube: continuam como data URL no banco. O destino é o mesmo bucket privado.
- Recusar `image_data_url` novas, depois que os apps que ainda as gravam (3.8.1) saírem de uso.
- Limpeza de avatares, fotos de clube e imagens de anotação substituídos.
