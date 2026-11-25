# Prévia no celular (build de produção pela Tailscale)

Para testar o app local num celular da tailnet. É um **build de produção** deste checkout
(`next build` + `next start`), não um segundo `next dev`: abre cada tela em ~1 s, contra 8–20 s do
servidor de desenvolvimento compartilhado.

## Uso

```sh
node scripts/phone-preview.mjs up       # build do checkout atual + start (menos de 1 min)
node scripts/phone-preview.mjs build    # para a prévia e gera apps/web/.next-phone
node scripts/phone-preview.mjs start    # (re)inicia `next start` em 127.0.0.1:43130, em segundo plano
node scripts/phone-preview.mjs status   # servidor, build, saúde e as rotas do `tailscale serve`
node scripts/phone-preview.mjs stop
```

Depois de mudar o código, rode `up` de novo: o build não acompanha as edições. O log fica em
`.local/phone-preview/server.log`. Não mexe nos servidores do Harbor (43122 e 43125).

No celular (com o app da Tailscale ligado): `https://<máquina>.<tailnet>.ts.net:8450`. O nome vem de
`PHONE_PREVIEW_HOST` ou, se não definido, do MagicDNS (`tailscale status --json`).

## Uma vez por máquina

```sh
sudo tailscale serve --bg --https=8450 http://127.0.0.1:43130   # o app
sudo tailscale serve --bg --https=8451 http://127.0.0.1:54381   # o Supabase local
```

O celular nunca vê `127.0.0.1`: o app aponta o Supabase para `:8451` e o site para `:8450`. O próprio
servidor também fala com o Supabase por `:8451` (o nome do cookie de sessão depende desse endereço).
Para desligar: `sudo tailscale serve --https=8450 off` e `--https=8451 off`. Portas alternativas:
`PHONE_PREVIEW_PORT`, `PHONE_PREVIEW_WEB_HTTPS_PORT`, `PHONE_PREVIEW_SUPABASE_HTTPS_PORT`.

## Como o build de produção usa o catálogo local

O catálogo em arquivo (CGDB, `CATALOG_SOURCE=local-file`) e as capas locais só existem em
desenvolvimento. A prévia liga o mesmo comportamento com um opt-in explícito,
`LOCAL_PREVIEW_BUILD=1` (servidor, lido em tempo de execução) e o gêmeo
`NEXT_PUBLIC_LOCAL_PREVIEW_BUILD=1` (cliente, fixado no build). A regra fica em
`apps/web/src/lib/local-preview.ts` e **nunca liga em produção**: é recusada com `VERCEL`/`VERCEL_ENV`
definidos e exige um Supabase em loopback ou `*.ts.net`; o `next.config.ts` recusa o build nesses casos.

- O celular (host em `NEXT_ALLOWED_DEV_ORIGINS`) lê fichas de jogo, capas e screenshots locais.
- O Estúdio (`/mvp`), o JSON do catálogo e a revisão de sinopses continuam só em `localhost` e só em
  `next dev`.

## Envio de fotos

Quando o Storage do Supabase local está rodando, a prévia liga o envio de fotos (perfil e clube): os
arquivos vão para o bucket `clubedojogo-public` do Storage local, como irão para o R2 em produção
(`docs/media-r2.md`), e o celular os vê por `:8451`. Sem o Storage, o perfil aceita só links, como no
`next dev`. O Storage sobe com o Supabase local; um stack iniciado antes de 24/11/2026 precisa ser
reiniciado para ganhá-lo.

## Se algo não abrir

- **502**: a prévia não está rodando (`status`, depois `start` ou `up`).
- **Ficha de jogo "Jogo não encontrado"**: era a causa antiga. `/api/games/<id>` só aceitava o host
  `localhost`, e o celular chega com o host da tailnet; agora aceita os hosts da prévia.
- **Trailer**: esta máquina bloqueia `youtube.com` no `/etc/hosts` de propósito. A ficha não depende
  dele: o fundo usa a capa e o player só carrega ao tocar em "play" (no celular funciona).
- Contas de teste: `ana@local.test`, `bruno@local.test`, `carla@local.test` (senha em
  `infra/app-db/seed-review-data.mjs`). Não altere dados de `catalogo@local.test`.
