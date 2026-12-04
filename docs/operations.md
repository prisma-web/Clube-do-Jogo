# Operação da versão pública

Esta branch é local. Produção exige reconciliação de migrations, backup restaurável e homologação.

<details><summary>Ambiente e comandos</summary>

- `npm ci`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.
- `harbor start clube-do-jogo/local`: web em 43122, PostgreSQL isolado em 55482 e Catalog Studio
  interno em 43124. Token estritamente local: `local-catalog-operator`.
- Catálogo: `CATALOG_DATABASE_URL=... npm run worker -- migrate`, depois `seed`, `pilot`, `run 1`,
  `status`. `pilot` limita o enriquecimento ao coorte de dez; não habilite
  `CATALOG_ALLOW_FULL_CATALOG=true` no piloto.
- Curadoria operada localmente: `npm run catalog:index -- add "Título" 50`,
  `npm run catalog:index -- prioritize UUID 50 80` (prioridade manual e popularidade 0–100) e
  `npm run catalog:index -- refresh UUID`. O refresh não remove a ficha publicada e recusa lease
  ativo. A fila combina prioridade manual, demanda logarítmica e popularidade; notas/datas só
  devem orientar curadoria quando verificadas, sem inventar métricas para o piloto.
- Limite de capacidade da conta CLI gera exit code 75 e pausa o daemon pesquisador por 30 minutos;
  não percorre a fila inteira tentando chamadas enquanto a capacidade está esgotada.
- Credenciais de produção separadas: conexão web membro de `catalog_app` (leitura + demanda),
  pesquisador de `catalog_researcher` (jobs/candidatos), publicador de `catalog_publisher` (fichas,
  versões e estado da publicação), operador com permissões administrativas separadas para curadoria
  e mídia. `SET ROLE` local limita cada pool, mas não substitui logins não-superuser no deploy.
- `apps/catalog-worker/src/publish.ts <candidateId>` publica somente candidato aprovado, com
  credencial exclusiva do publicador. Research não recebe essa credencial.
- `npm run test:worker`, `test:portability` e `test:media`: recuperação do worker, transporte
  integral e ciclo de mídia com fixtures locais. `test:media` exige Auth local já inicializado.
- `npm run test:billing`: webhook HTTP em 43122 com o segredo **exclusivamente local**
  `whsec_local_fixture_not_a_provider_credential` em `apps/web/.env.local`; não usa Stripe real.
- `npm run test:e2e`: Chromium local (`/usr/bin/google-chrome`), web dev em 43122 e build smoke
  em 43123. Use Harbor para iniciar/parar esses ambientes; compile antes de iniciar smoke.
- `npm run test:load`: fixtures de 50 membros e clubes independentes; preserva dados de teste.
- `CATALOG_DATABASE_URL=... node --experimental-strip-types apps/catalog-worker/src/metrics.ts --check`
  emite JSON e exit code 2 para disco temporário <2 GB, fila pendente >24h ou >20 revisões humanas.
  São limiares locais de desenvolvimento, não SLOs aprovados. Conectar a um monitor externo no deploy.
- `harbor start clube-do-jogo/catalog` mantém pesquisador e publicador em processos separados;
  consome capacidade da conta CLI apenas quando há pesquisa. Aprovações válidas são publicadas
  automaticamente pelo segundo processo; reprovações permanecem retidas. SIGTERM libera
  lease; crash abrupto é recuperável após expiração do lease de 15 minutos.
- O executor padrão é `gpt-5.6-luna`/`high`, sempre explícito. Pode ser alterado com `CATALOG_MODEL` e
  `CATALOG_REASONING_EFFORT`; a configuração efetiva e cada execução aparecem em “Agente e fontes”.
  Cada sessão é efêmera, read-only, sem shell, com timeout de dez minutos, scratch em `/tmp` e ambiente
  reduzido que não inclui DSNs/chaves do app. Consulte [o piloto](catalog-pilot.md) antes de processar.
- `npm run worker -- recheck UUID` cria um novo candidato auditável a partir do mais recente e repete
  somente validação/revisão adversarial. Use após corrigir um campo controlado ou rascunho; não altera
  o candidato anterior nem concede aprovação humana.
- Vercel: o `vercel.json` da raiz monta `apps/web` com o Root Directory em `./`; instalar dependências do workspace e manter acesso
  aos pacotes da raiz. Não vincular esta branch à produção antes da homologação.

</details>

<details><summary>Recuperação e incidentes</summary>

1. Desabilitar checkout com `BILLING_ENABLED=false` em falha de concessão.
2. Preservar pedidos/eventos; corrigir causa e reprocessar pelo mesmo identificador idempotente.
3. Pausar worker em limite de disco/capacidade; jobs interrompidos retornam após lease.
4. Fazer `pg_dump -Fc` para backup do catálogo; restaurar em banco isolado antes de confiar no backup.
5. Copiar mídia por interface S3, validar manifestos/hashes e trocar endpoint na configuração.
6. Migrations do produto são progressivas: nunca resetar o projeto Supabase vinculado.
7. Coletar métricas de latência, erros, fila/idade dos jobs, revisão humana, disco temporário,
   crescimento do banco e storage. `/api/health` expõe estado mínimo sem segredos.

`portable-snapshot.ts export|import FILE.jsonl.gz` transporta o catálogo completo com representação
PostgreSQL preservada; importa apenas em tabelas vazias. Snapshot inicial em `data/catalog/`.
`copy-media.ts` usa origem `CATALOG_S3_*` e destino `TARGET_S3_*`, verifica hashes, mantém chaves e
nunca remove a origem. Provedores reais, rede e custos ainda precisam de homologação.

`ingest-media.ts FILE RIGHTS_MANIFEST.json` exige identidade permitida, hash no object key, MIME
real, licença permitida, URL da base de uso e atribuição. Um manifest não comprova sozinho direitos:
o operador deve verificá-los. Arquivo local só é removido após upload/hash e commit do manifesto.

`takedown.ts OBJECT_KEY REASON` apenas mostra preview; `--apply` retira referências versionadas,
atualiza a projeção no app via `APP_DATABASE_URL`, remove o objeto e invalida CDN. Declare
`CATALOG_CDN_MODE=none` somente sem CDN; caso contrário, configure webhook HTTPS autenticado com
`CATALOG_CDN_PURGE_URL`/`CATALOG_CDN_PURGE_TOKEN`. O receptor aceita `{urls:[...]}` e só deve responder
2xx após concluir a invalidação. É um contrato de integração, não um adapter Cloudflare já homologado.
Falhas deixam auditoria e permitem repetir o mesmo comando; uma retirada ativa impede novo upload
ou publicação daquele objeto. Downloads já salvos por terceiros não podem ser revogados.

Workers de manutenção/notificações usam credenciais próprias, nunca as do pesquisador. Execute
`apps/operations-worker/src/maintenance.ts` periodicamente para avisos de expiração e métricas da
outbox; o envio requer VAPID real. Configurar agenda e alertas externos faz parte do deploy.

`apps/operations-worker/src/metrics.ts --check` mostra contagens diárias agregadas e retorna exit
code 2 se há reembolsos parciais aguardando revisão em `billing_manual_reviews`. Não guarde PII nos
contadores. A fila financeira só deve ser resolvida por operador após a política aprovada; seu
recebimento não revoga automaticamente uma licença nem representa reembolso enviado ao provedor.

O Auth local exige confirmação de e-mail e troca segura de senha; e-mails são interceptados em
`http://127.0.0.1:54384`. O CLI Supabase instalado publica portas em todas as interfaces: execute
apenas em máquina/rede de desenvolvimento confiável, sem túnel ou exposição pública. O web server e
o PostgreSQL do catálogo usam loopback. Não copie chaves locais compartilhadas para produção.

</details>

<details><summary>Fontes técnicas consultadas</summary>

- [Transações PostgreSQL](https://node-postgres.com/features/transactions).
- [Integridade S3](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/s3-checksums.html).
- [Codex não interativo](https://developers.openai.com/codex/noninteractive/), junto ao `codex exec --help`
  instalado. O executor usa CLI autenticado, sem API key, com ambiente restrito e sandbox read-only.
- Documentação instalada do Next 16.2.12: route handlers, dynamic routes e proxy.
- [Mailpit para testes de integração](https://mailpit.axllent.org/docs/integration/): leitura das
  mensagens locais de confirmação, recuperação e reautenticação sem envio a destinatários externos.

</details>

## Autenticação por e-mail (Supabase de produção)

Sintoma conhecido: ao criar conta, o link do e-mail leva a `localhost`, ou o e-mail nunca chega.
Três configurações no painel do Supabase resolvem — todas em **Authentication**:

1. **URL Configuration → Site URL**: a origem pública do app (ex.: `https://<dominio>`), nunca
   `http://localhost:3000`. É o destino usado quando o redirect pedido não é permitido e é o
   `{{ .SiteURL }}` dos modelos de e-mail.
2. **URL Configuration → Redirect URLs**: `https://<dominio>/auth/callback**` e
   `https://<dominio>/auth/confirm**` (e as URLs de preview, se houver). Sem isso o Supabase
   ignora o `emailRedirectTo` do app e cai na Site URL.
3. **SMTP Settings**: um provedor próprio (Resend, Postmark, SES…). O SMTP embutido do Supabase só
   entrega para membros da equipe do projeto e tem limite de poucos e-mails por hora; para os
   demais endereços o cadastro diz "enviamos um link", mas nada chega.
4. **Email Templates**: use os modelos de `infra/local-supabase/supabase/templates/` (links
   `{{ .SiteURL }}/auth/confirm?token_hash=…`), que funcionam quando o link é aberto em outro
   aparelho ou navegador.

O app também exige `NEXT_PUBLIC_SITE_URL` HTTPS público no build de produção e recusa origens
locais (`lib/site-url.ts`). Quando o e-mail já tem conta, a tela de cadastro agora orienta a
entrar ou recuperar a senha em vez de dizer que enviou um link (o Supabase não envia nada nesse
caso). No ambiente local, cadastros entram direto e os demais e-mails ficam no Mailpit
(`http://127.0.0.1:54384`).

## Publicar uma novidade no Início

As novidades escritas pela equipe ficam na tabela `staff_posts`. Ainda não há tela para escrevê-las: use o
Table Editor do Supabase (Insert row).

- `title`: até 140 caracteres. `summary`: a linha do cartão, até 400.
- `body`: o texto da página; quebras de linha são mantidas.
- `cover_url` e `link` (opcionais): endereço `https://…` ou caminho do site (`/goty-2026`).
- `published_at`: vazio é rascunho; com data, aparece para todos a partir dela.

## Desligar o tema do perfil

O tema do perfil é uma experiência e tem um desligamento único, para o site e o app, sem deploy. No SQL Editor do
Supabase:

```sql
UPDATE public.platform_settings SET profile_themes = false;
```

A opção some da edição do perfil e todo perfil volta ao tema de quem visita na próxima vez que for aberto. As escolhas
ficam guardadas; `true` religa tudo como estava.
