# Onde hospedar os bancos: app, CGDB e o legado do IGDB

Estudo de 24/11/2026, feito sem acesso à produção (Supabase e Vercel). Os números de produção ficam
marcados como **a medir**; os demais foram medidos nesta máquina ou lidos nas páginas oficiais nesta
data. O objetivo é decidir onde o banco do app e o catálogo próprio (**CGDB**, Club Games Database)
devem morar, quanto isso custa e como publicar o catálogo e migrar o histórico sem perder nada.

## Resumo em uma página

- **O Supabase Free não é um obstáculo agora.** O banco do app é pequeno: texto de 50 pessoas
  ocupa poucos MB por ano. O que pesa são as **imagens guardadas como texto dentro das linhas**
  (anotações e foto do clube). O teto do Free é de 500 MB por projeto.
- **O CGDB cabe folgado num Postgres gratuito.** Os 2.649 jogos de hoje ocupam **~23 MB** no
  Postgres (medido). Com 10 mil jogos a estimativa é de 100 a 200 MB; com 50 mil, de 0,5 a 1 GB.
- **As imagens do catálogo não devem ir para nenhum banco.** Hoje são ~405 MB de WebP: capas e
  galeria. O lugar delas é um armazenamento de objetos com saída gratuita: Cloudflare R2, que dá
  10 GB grátis e não cobra a saída de dados.
- **Os riscos reais do Free não são de espaço:**
  - não há backup automático;
  - o projeto pausa depois de uma semana sem uso;
  - a Vercel Hobby proíbe uso comercial e roda agendamentos no máximo uma vez por dia;
  - a saída de dados é de só 5 GB por mês.

  Todos têm contorno barato, descrito na seção 7.
- **A DigitalOcean não compensa hoje.** O Supabase auto-hospedado pede no mínimo 4 GB de RAM: cerca
  de US$ 29/mês com backup, mais caro que o Supabase Pro (US$ 25), e com toda a operação por nossa
  conta. Trocar por um Postgres "puro" exigiria reescrever login, regras de acesso e tempo real no
  web e no mobile. Além disso, a DigitalOcean não tem região no Brasil.
- **Recomendação:** o app continua no Supabase. O CGDB vai para um Postgres separado e gratuito
  (Neon Free ou um segundo projeto Supabase Free), as imagens para o R2, e um backup diário próprio
  passa a rodar.
- **Quando migrar para o Pro (US$ 25/mês, e Vercel Pro US$ 20 por pessoa):** quando houver cobrança
  de usuários ou quando o banco do app passar de ~350 MB, o que vier primeiro.
- **Ordem obrigatória na reconciliação do legado:** os jogos já usados em produção precisam ser
  ligados ao CGDB **antes** de ligar a busca do CGDB em produção (seção 6).

## Vocabulário mínimo

- **Postgres:** o programa de banco de dados que usamos nos dois bancos.
- **Projeto Supabase:** um Postgres hospedado pelo Supabase. Vem com login (Auth), uma API automática
  sobre as tabelas (PostgREST), tempo real (Realtime) e armazenamento de arquivos (Storage).
- **RLS (Row Level Security):** regras dentro do Postgres que decidem quem lê e escreve cada linha.
  É o que permite ao app e ao celular falarem direto com o banco com segurança.
- **RPC:** uma função SQL que o app chama como se fosse um endpoint.
- **Egress (saída de dados):** bytes que saem do provedor para a internet. Planos gratuitos limitam a
  saída, não a entrada.
- **Pooler:** um intermediário que reaproveita conexões. As funções da Vercel abrem e fecham muitas
  conexões, e o pooler evita esgotar o banco.
- **Droplet:** uma máquina virtual da DigitalOcean (um "VPS").
- **Armazenamento de objetos / CDN:** guarda arquivos (as capas) e os entrega por servidores
  espalhados pelo mundo. Exemplos: Cloudflare R2, DigitalOcean Spaces, Supabase Storage.
- **Snapshot / release:** uma fotografia completa e versionada do catálogo, publicada de uma vez.
- **Upsert idempotente:** "insira, ou atualize se já existir", repetível sem duplicar nada.
- **PITR:** restaurar o banco para qualquer minuto do passado. É pago no Supabase.

## 1. O que existe hoje

### 1.1 Supabase: o banco do app

Tudo o que é das pessoas e dos clubes vive num único projeto Supabase de produção, **com dados
reais**. O schema local, que já inclui as migrações pendentes deste branch, tem:

- **66 tabelas** em `public`, **138 funções** (RPCs e gatilhos) e **158 políticas de RLS**. Por
  exemplo:
  - clubes, ciclos e votos: `clubs`, `club_cycles`, `votes`, `ranking_snapshots`;
  - diário: `game_statuses`, `game_logs`, `game_progress`, `game_notes`;
  - social: `club_comments`, `club_messages`, `club_meetings`, `user_notifications`;
  - perfil: `profiles`, `favorite_games`, `game_lists`;
  - cobrança: `billing_*`, desligada.
- **`games`** é a ficha local de cada jogo usado. Outras **18 colunas de 17 tabelas** apontam para
  ela, entre elas votos, ciclos, diário, favoritos, listas e anotações.
  - Na `master` (produção), `games` funciona como **cache de buscas no IGDB**: todo jogo que aparece
    numa busca é gravado lá, usado ou não.
  - Neste branch, `games` recebe os jogos do CGDB por **projeção**: a função
    `project_catalog_game`, protegida por número de revisão, copia a ficha publicada para `games` e
    registra o par em `catalog_game_links`. Isso acontece sob demanda, quando alguém busca ou abre
    o jogo.
- **Auth:** e-mail e senha com confirmação, login social (Google, Discord, GitHub), TOTP e Turnstile
  (captcha). Os modelos de e-mail estão em `infra/local-supabase/supabase/templates/`.
- **Realtime:** 13 tabelas na publicação `supabase_realtime` (votos, comentários, conversa, encontros,
  notificações etc.).
- **Storage:** **não é usado.** As imagens enviadas por pessoas ficam **dentro das linhas, como
  texto base64 (data URL)**:
  - `game_notes.image_data_url`: até 1,5 MB de texto por imagem e cota de **50 MB por pessoa**
    (`20261126040000_payload_limits.sql`);
  - `club_pictures.image_data_url`: até 600 mil caracteres, uma foto por clube;
  - **a imagem é copiada de novo** em `cycle_note_snapshots` quando um ciclo fecha. Cada imagem de
    anotação usada num ciclo ocupa, portanto, o dobro.
- **Avatares e logos** são só URLs externas (Google, Discord, GitHub). Não ocupam o banco.

### 1.2 CGDB: o catálogo próprio

Existem **duas trilhas**, e é importante não confundi-las.

1. **Trilha "arquivo", onde está o catálogo de verdade hoje.** Fica em `.local/catalog-mvp/`, fora do
   Git, num único `catalog.json` (23 MB) mais pastas de mídia.
   - Os scripts são os de `scripts/catalog-mvp/` (`npm run catalog:mvp`, `catalog:batch`, refino
     por LLM), operados pelo Estúdio local.
   - O web lê esse arquivo só em desenvolvimento (`CATALOG_SOURCE=local-file`, em
     `apps/web/src/lib/local-catalog.ts`).
   - Hoje são **2.649 jogos admitidos e 2.617 prontos**, numa fila priorizada de 10.324 identidades
     (`priority-index.json`).
   - Cada jogo tem um **QID do Wikidata**, e **2.639** deles têm no cache o ID do IGDB no Wikidata
     (propriedade P5794, um "slug"). Isso vai ser a chave da reconciliação.
2. **Trilha "Postgres", o caminho de produção.** É um banco separado, lido pelo web através de
   `CATALOG_DATABASE_URL` (`apps/web/src/lib/catalog.ts`).
   - Conecta como o papel `catalog_app`, com no máximo 4 conexões e timeout de 5 s.
   - Schema em `infra/catalog-db/001…011`: `catalog_index` (identidade, apelidos, prioridade,
     demanda, índice `pg_trgm`), `published_games` (ficha publicada em JSON, com `revision`),
     `catalog_versions` (histórico), `catalog_jobs` e `catalog_candidates` (pesquisa),
     `media_manifests` e tabelas ricas (`game_releases`, `media_assets`, `field_assertions`…).
   - Papéis separados: `catalog_app` (leitura e pedidos), `catalog_researcher`,
     `catalog_publisher` e o do Estúdio.
   - Ferramentas em `apps/catalog-worker/src/`:
     - `publish.ts`: publica candidato aprovado;
     - `portable-snapshot.ts`: exporta e importa o catálogo inteiro;
     - `copy-media.ts` e `ingest-media.ts`: mídia S3 com hash;
     - `takedown.ts`: retirada de imagem.
   - Também existe `apps/operations-worker/src/map-catalog.ts`, que liga um jogo antigo do app a uma
     identidade do CGDB.
   - Esse banco só tem o **piloto de 100 jogos** (`data/catalog/pilot-20260908.jsonl.gz`).
   - **Não encontrei um exportador do `catalog.json` para o schema Postgres.** Esse é o primeiro
     pedaço a construir.

### 1.3 Mídia

- **Produção (master):** as capas e screenshots são URLs de `images.igdb.com`, servidas pelo IGDB.
- **CGDB:** WebP comprimido. Capas com qualidade 80, até 600×900; galeria até 1280×960.
  - Hoje são servidas localmente por `/api/local-catalog/<id>/cover`.
  - Em produção, o app espera uma origem pública `CATALOG_MEDIA_PUBLIC_URL`, que entra no CSP e
    precisa de CORS.
  - O código de mídia fala S3, que é compatível com R2, Spaces e Supabase Storage.
- `next/image` é usado em um só lugar. A otimização de imagem da Vercel não é um custo relevante.

### 1.4 Vercel e tarefas em segundo plano

- **Vercel:** hospeda o web (Next.js 16), as rotas `/api/*` (busca, descoberta, pedidos ao
  catálogo, push, saúde, cobrança) e o `proxy.ts`, que verifica o JWT localmente.
- **O web fala com dois bancos:**
  - com o Supabase pelo `supabase-js`, do navegador e do servidor;
  - com o CGDB por conexão Postgres direta, só do servidor.
- **O app Expo fala direto com o Supabase**, incluindo o Realtime.
- **Worker de push** (`/api/push/worker`, protegido por `CRON_SECRET`): entrega a outbox, os
  pushes web e Expo e os lembretes de encontro. O runbook pede que ele rode **a cada 1–5 minutos**.
- **`apps/operations-worker`** (manutenção e métricas) e **os jobs do catálogo** (coleta, refino por
  LLM) rodam **nesta máquina**, não em produção.

### 1.5 O roteiro de deploy (`docs/deploy-runbook.md`)

1. Backup e restauração de teste.
2. Reconciliar o histórico de migrações e aplicar as pendentes `20261124*`…`20261129*`.
3. Painel do Supabase: URLs, SMTP, modelos de e-mail, TOTP, chaves JWT assimétricas, Realtime.
4. Variáveis e agendamento na Vercel.
5. **Catálogo em produção: decisão pendente.** É o tema deste documento.
6. Testes pós-deploy.
7. App mobile.

## 2. Tamanhos e crescimento

### 2.1 O catálogo (medido nesta máquina)

| Item | Hoje |
|---|---|
| Jogos admitidos / prontos | 2.649 / 2.617 |
| `catalog.json` | 23,3 MB; média de 8,5 KB por jogo, sendo 12 MB só de proveniência |
| Capas (WebP) | 2.634 arquivos, **111,9 MB**, média de 42 KB |
| Galeria (WebP) | 4.705 imagens de 1.253 jogos, **292,9 MB**, média de 62 KB |
| Histórico de capas (`*.before-*`) | 658 arquivos (não se publicam) |
| Pasta inteira, com cache e backups | ~1,1 GB (só local) |

Para medir o Postgres, carreguei os 2.649 jogos num Postgres 16 descartável, no formato que o app
lê. Foram três tabelas:

- `catalog_index`, com índice trigram;
- `published_games`, com a ficha pública, URLs reescritas para o CDN, lançamentos e sinopses
  bilíngues;
- `catalog_versions`, com uma versão por jogo e a proveniência como evidência.

| Tabela, com índices | Tamanho |
|---|---|
| `catalog_index` | 1,8 MB |
| `published_games` | 7,1 MB; ficha média de 2,3 KB comprimida |
| `catalog_versions` | 14,4 MB |
| **Total do catálogo** | **~23 MB**, cerca de 9 KB por jogo |

**Projeções.** São lineares, com margem de ×1,5 a ×2 para revisões e para as tabelas ricas, que
ainda não estão populadas:

| Jogos | Postgres do CGDB | Mídia (capas + galeria no ritmo atual) | Mídia só de capas |
|---|---|---|---|
| 2.649 (hoje) | ~23 MB | ~405 MB | ~112 MB |
| 10.000 | **100–200 MB** | ~1,5 GB | ~420 MB |
| 50.000 | **0,5–1 GB** | ~7,6 GB | ~2,1 GB |

O espelho em `games` no banco do app custa ~1 KB por jogo mais índices. Ele só cresce com os jogos
efetivamente buscados ou usados.

### 2.2 O banco do app

- **Local:** o banco local ocupa 927 MB, mas **não representa a produção**. Quase tudo são sobras
  de testes de carga: `votes` tem 145 linhas e 820 MB de índices inchados.
- **Conteúdo vivo:**
  - medido linha a linha, soma **~1 MB**;
  - as linhas de texto têm 100–300 bytes;
  - a única foto de clube de teste ocupa 420 KB.
- **Produção: a medir** (consultas na seção 6, P0).
- **Estimativa para 50 pessoas:**
  - **Texto:** votos, diário, comentários, conversa e notificações somam algo como **20–100 MB por
    ano**, numa estimativa generosa (50 mil mensagens de chat por ano dão ~15–25 MB com índices). A
    tabela `user_notifications` merece uma regra de expurgo.
  - **Imagens em data URL:** são o fator dominante.
    - Base64 aumenta o arquivo em ~33%, e a cópia no snapshot do ciclo dobra.
    - Exemplo realista: 10 pessoas postando 2 imagens de ~300 KB por mês dão ~70 MB por ano, ou
      **~145 MB por ano com a cópia**.
    - Pior caso permitido pela cota: 50 pessoas × 50 MB = **2,5 GB**, mais as cópias.
  - **Overhead do próprio Supabase:** auth, realtime e catálogo interno ocupam ~20–30 MB fixos.
- **Saída de dados:** imagens em linhas também gastam egress, porque cada leitura de anotação com
  imagem ou da foto do clube passa pela API do Supabase. Com 5 GB por mês no Free, isso é
  administrável com 50 pessoas. Imagens grandes repetidas, porém, consomem a cota rápido.
- **Conclusão:** **texto nunca será o problema; imagens em linhas serão.** A solução de médio prazo
  já está anotada na própria migração: mover para o Storage ou o R2, deixando na linha só o caminho
  do arquivo.

## 3. Supabase Free × Pro (lido em 24/11/2026)

| | Free | Pro |
|---|---|---|
| Preço | US$ 0 | **US$ 25/mês**, com US$ 10 de crédito de computação |
| Máquina | Nano: CPU compartilhada, até 0,5 GB de RAM | Micro: 1 GB de RAM |
| Banco | **500 MB por projeto** | 8 GB de disco, depois US$ 0,125/GB |
| Saída de dados | **5 GB** sem cache + 5 GB com cache | 250 GB + 250 GB, depois US$ 0,09/GB |
| Storage de arquivos | 1 GB, até 50 MB por arquivo | 100 GB |
| Usuários ativos/mês | 50.000 | 100.000 |
| Realtime | 200 conexões simultâneas, 2 milhões de mensagens/mês | 500 conexões, 5 milhões de mensagens |
| Backups | **Sem backup automático** (a documentação manda usar `supabase db dump`) | Diários, 7 dias |
| PITR | não | ~US$ 100/mês (7 dias) |
| Pausa por inatividade | **Pausa após ~1 semana** sem atividade; retomada manual no painel | Nunca pausa |
| Projetos grátis | **2 por conta**, contando todas as orgs em que você é dono ou admin; pausados não contam | — |

**Detalhes que mudam a decisão:**

- **Passar dos 500 MB não deixa o banco somente-leitura.** Somente-leitura acontece com 95% do
  disco ocupado. Passar da cota pode trazer **restrição por uso justo**, com respostas HTTP 402.
  Ela é calculada pela média do período, então apagar dados não resolve na hora.
- **A pausa exige pouca atividade para ser evitada.** "Algumas requisições por dia" bastam. Um
  clube ativo não pausa, mas um mês parado (férias) pode pausar. A retomada vale por 1 ano. Uma
  página antiga fala em 90 dias: **conflito na documentação**.
- **Conexão de fora:**
  - a conexão direta é **só IPv6**, a não ser com o add-on IPv4 (Pro, US$ 4/mês);
  - o **pooler (Supavisor) funciona em IPv4 também no Free**, e é por ele que a Vercel e os
    scripts devem conectar.
- **Teto de gastos do Pro**, ligado por padrão: bloqueia o excesso em vez de cobrar. Não cobre
  computação nem add-ons.

Fontes: supabase.com/pricing; supabase.com/docs/guides/platform/billing-on-supabase, …/compute-and-disk,
…/database-size, …/backups, …/cost-control, …/free-project-pausing, …/ipv4-address; …/realtime/limits.

## 4. As opções

### 4.1 Preços de referência (lidos em 24/11/2026)

**DigitalOcean** (digitalocean.com/pricing/droplets, /pricing/managed-databases,
/pricing/spaces-object-storage; docs de backups, snapshots e regiões):

- **Droplets básicos:**

  | Preço | RAM | Disco | Tráfego incluído |
  |---|---|---|---|
  | US$ 4 | 512 MB | 10 GB | 500 GB |
  | US$ 6 | 1 GB | 25 GB | 1 TB |
  | US$ 12 | 2 GB | 50 GB | 2 TB |
  | US$ 24 | 4 GB, 2 vCPU | 80 GB | 4 TB |

- **Backup do droplet:** +20% do preço para semanal, +30% para diário.
- **Snapshot:** US$ 0,06/GB por mês.
- **Postgres gerenciado:** desde ~US$ 15/mês, com 1 GB de RAM, 10 GB e PITR de 7 dias. Pricing e
  documentação divergem por US$ 0,15.
- **Spaces:** US$ 5/mês com 250 GB e 1 TB de saída, CDN incluído.
- **Regiões: nenhuma no Brasil.** As mais próximas ficam na costa leste dos EUA (NYC, ATL, RIC).

**Outras opções gratuitas:**

- **Neon Free** (neon.com/pricing): 1 GB por projeto, 100 horas de computação por mês, desliga
  sozinho após 5 min parado e religa no próximo acesso (a primeira consulta demora mais), 5 GB de
  saída e restauração de até 6 h.
- **Aiven Free:** 1 GB de disco e 20 conexões. Não permite escolher região.
- **Cloudflare R2:** 10 GB grátis por mês e **saída gratuita sem limite**. Depois disso, US$ 0,015/GB.

**Vercel Hobby** (vercel.com/docs/plans/hobby, /legal/terms, /docs/cron-jobs):

- **Uso não comercial apenas.**
- 100 GB de transferência e 1 milhão de invocações por mês; funções de até 300 s.
- **Agendamentos no máximo 1 vez por dia.**
- Vercel Pro: US$ 20 por pessoa por mês.

### 4.2 Comparação

| Opção | Custo/mês | Esforço inicial | Operação contínua | Principal risco |
|---|---|---|---|---|
| **(a)** Tudo no Supabase Free: catálogo num schema do mesmo projeto, ou num 2º projeto Free | US$ 0 | Baixo | Baixa | Teto de 500 MB, sem backup, pausa |
| **(b)** Supabase Pro, catálogo no mesmo projeto | **US$ 25** | Baixo | Baixa | Custo fixo antes de haver receita |
| **(c)** App no Supabase Free + CGDB fora: **Neon Free** / droplet US$ 6 / DO gerenciado | US$ 0 / ~US$ 7 / ~US$ 15 | Baixo | Baixa a média | Dois bancos para manter |
| **(d)** Tudo num droplet: Supabase auto-hospedado, ou Postgres puro | ~US$ 29 (4 GB + backup); ~US$ 58 no tamanho recomendado | **Alto**: semanas | **Alta** | Você vira o administrador do Supabase |
| **(e)** Igual a (d), mais o frontend no droplet | Igual ou maior que (d) | Muito alto | Muito alta | Perde CDN, previews e deploy automático da Vercel |

Em todas as opções, **a mídia do catálogo vai para o R2** (US$ 0 até 10 GB). Nenhuma delas resolve
sozinha o backup do Free.

### 4.3 Cada opção em detalhe

**(a) Tudo no Supabase Free**

- *Catálogo num schema do mesmo projeto:*
  - É o mais simples: um só banco e um só backup. A projeção para `games` poderia ser uma consulta
    local.
  - **Cuidados de segurança:** tabelas novas em `public` ficam expostas na API automática do
    Supabase, então o catálogo teria de ir para um schema próprio (`catalog`), fora de "Exposed
    schemas". O código atual usa nomes sem schema e conecta com `-c role=catalog_app`; seria
    preciso ajustar o `search_path` e conferir se o pooler aceita esse parâmetro (**verificar**).
  - **Contra:** as publicações do catálogo passam a escrever no banco de produção do app. Os dois
    também dividem o teto: 500 MB, menos as imagens do app.
  - Serve até ~10 mil jogos, se as imagens das anotações ficarem pequenas.
- *Catálogo num 2º projeto Free:* isola as cargas. Por outro lado:
  - gasta o segundo projeto grátis da conta, e é preciso confirmar se você já usa projetos Free em
    outras orgs;
  - tem o mesmo teto de 500 MB, sem backup;
  - se ninguém buscar por uma semana, o projeto pausa.

**(b) Supabase Pro**

- Elimina a pausa e traz backup diário de 7 dias, 8 GB de disco (50 mil jogos cabem com folga no
  mesmo projeto, num schema `catalog`) e 250 GB de saída.
- O esforço técnico é zero além de (a).
- A objeção é só o preço: **US$ 25/mês** fixos, sem receita. Com cobrança, entra também a **Vercel
  Pro** (US$ 20), porque o Hobby proíbe uso comercial. Ficam ~US$ 45/mês.

**(c) App no Supabase Free + CGDB fora**

- **Por que faz sentido:** o CGDB de produção é, na prática, uma **cópia publicada** do catálogo que
  vive nesta máquina. Se esse banco se perder, republica-se tudo a partir do snapshot. Por isso a
  falta de backup pesa pouco ali.
- **A exceção são os pedidos dos membros:** `catalog_jobs` e `catalog_demand` são escritos pelo app
  em produção. Eles precisam ser baixados periodicamente (seção 5).
- **Neon Free:**
  - 1 GB por projeto, o dobro do Supabase;
  - não pausa de forma permanente: religa sozinho, com ~1 s a mais na primeira busca depois de
    5 min parado;
  - tem pooler e suporta `pg_trgm`;
  - tem *branches*, cópias baratas que servem para ensaiar uma publicação.
  - **Verificar:** se há região em São Paulo e se o pooler aceita o parâmetro `options` usado pelo
    app. Na falta dele, crie um login que herda `catalog_app`.
- **Droplet de US$ 6 com Postgres:** ~US$ 7,20 com backup semanal. Exige atualizar o sistema,
  firewall, TLS e monitorar o disco. Fica nos EUA.
- **Postgres gerenciado da DigitalOcean:** ~US$ 15, com o mínimo de operação. Só vale se o Neon
  ficar curto.

**(d) Tudo num droplet da DigitalOcean**

- *Supabase auto-hospedado:* roda ~10 serviços (Studio, gateway, Auth, PostgREST, Realtime, Storage,
  imgproxy, meta, Postgres, Edge Runtime, Supavisor).
  - O mínimo oficial é **4 GB de RAM, 2 núcleos e 40 GB**; o recomendado, 8 GB e 4 núcleos.
  - Não inclui backups gerenciados, PITR, métricas avançadas nem suporte.
  - As atualizações são manuais (`update.sh`), com risco de incompatibilidade entre versões.
  - Na prática: ~US$ 29/mês no mínimo, **mais caro que o Pro**, e você responde por segurança,
    certificados, e-mail, backups e atualizações.
- *Postgres puro, sem Supabase:* o droplet fica mais barato, mas o app depende do Supabase em quase
  tudo:
  - o `supabase-js` no web e no mobile;
  - `auth.uid()` em 158 políticas;
  - o Realtime em 13 tabelas;
  - TOTP, modelos de e-mail e Turnstile.

  Seria uma reescrita de backend de várias semanas. **Não recomendado.**
- **Latência:** sem região no Brasil, cada consulta do celular atravessa ~120–150 ms até os EUA. O
  Supabase oferece São Paulo.

**(e) Droplet também com o frontend**

- Some a Vercel: CDN, previews por branch, deploy por push, logs e TLS automáticos.
- O build do Next.js 16 precisa de 2 GB ou mais de RAM, além do Supabase auto-hospedado.
- Só faria sentido para fugir da cláusula comercial da Vercel com custo menor que US$ 20. Mesmo
  assim, um droplet de 8 GB custa mais que isso.

## 5. Fluxo de publicação do CGDB

**Objetivo:** os jobs locais (coleta, refino por LLM, revisão no Estúdio) continuam rodando à vontade
nesta máquina. A produção só recebe **releases fechadas e verificadas**, sem interromper o app.

```
Estúdio local (catalog.json + mídia)
   │ 1. build da release (exportador a construir)
   ▼
release-YYYYMMDD-N/  ── manifest.json (contagens, hashes, versão do schema)
   │ 2. upload da mídia nova ao R2 (chave = hash; nunca sobrescreve)
   │ 3. carga em tabelas de staging no CGDB de produção
   │ 4. verificação automática
   │ 5. aplicação: upsert por id, protegido por revisão, em lotes
   │ 6. atualizar os espelhos no app (games) dos jogos já ligados
   ▼
Produção: CGDB (leitura pelo app) + R2/CDN (imagens)
   ▲
   └── 7. "fluxo de volta": baixar pedidos/demanda dos membros para o Estúdio
```

1. **Build da release.** Um exportador lê o `catalog.json` e gera um `jsonl.gz` no formato de
   `portable-snapshot.ts`, mais um `manifest.json`.
   - Entram só fichas `ready`.
   - As URLs locais (`/api/local-catalog/<id>/cover`) são reescritas para
     `CATALOG_MEDIA_PUBLIC_URL/covers/<sha256>.webp`.
   - A release guarda o número da release, a contagem, o hash de cada arquivo e a lista de jogos
     removidos (que deve ser vazia, salvo retirada intencional).
   - A release é guardada (local e R2 privado) e passa a ser **o backup do catálogo**.
2. **Mídia antes dos dados.** Cada imagem sobe ao R2 com o hash no nome e
   `Cache-Control: public, max-age=31536000, immutable`.
   - Nada é sobrescrito: uma capa nova tem outro hash e outro nome. Por isso nenhum navegador mostra
     imagem velha e nenhuma ficha aponta para arquivo inexistente.
   - `ingest-media.ts` e `copy-media.ts` já fazem hash e manifesto.
   - CORS do bucket: permitir `GET` da origem do app (runbook, passo 4).
3. **Staging.** Um `COPY` para tabelas de rascunho (`catalog_staging.*`). O app nunca lê o staging.
4. **Verificação automática.** A publicação é recusada quando acontece qualquer um destes casos:
   - a contagem cai além do esperado;
   - aparece id duplicado;
   - uma ficha publicada some sem estar na lista de retiradas;
   - uma URL de mídia não responde 200 no CDN;
   - uma revisão é menor que a publicada;
   - uma ficha ficou sem título, capa ou sinopse.
5. **Aplicação sem parar o app.**
   - `INSERT … ON CONFLICT (id) DO UPDATE … WHERE excluded.revision > published_games.revision`,
     em lotes de ~500 linhas por transação, com `statement_timeout`. Também se insere em
     `catalog_versions` e `catalog_index`.
   - No Postgres, leitores não esperam por escritores (MVCC): a busca continua respondendo durante
     a carga, e cada jogo muda de uma vez.
   - **Não use troca de schema inteiro** (`RENAME` do schema). O app escreve em `catalog_index.demand`
     e `catalog_jobs` em produção, e uma troca apagaria esses pedidos.
   - Mudanças de estrutura do CGDB seguem a regra do app: migrações aditivas e idempotentes,
     aplicadas antes da release que as usa.
6. **Sincronizar os espelhos do app.** Hoje `project_catalog_game` só roda quando alguém busca ou
   abre um jogo, então um jogo de um ciclo antigo ficaria com dados velhos.
   - Depois de cada release, um script com a chave de serviço do Supabase percorre
     `catalog_game_links` e chama `project_catalog_game` para cada jogo cuja revisão no CGDB seja
     maior que a do link.
   - A função já usa trava por jogo e ignora revisões antigas, então rodar duas vezes não causa
     dano.
7. **Fluxo de volta.** Um job baixa `catalog_jobs` e `catalog_demand` novos da produção para o
   Estúdio, que decide o que pesquisar.
8. **Credenciais:**
   - **Web:** um login só com `catalog_app` (leitura, pedidos e demanda).
   - **Publicação:** um login com `catalog_publisher`, usado só pelo script de publicação desta
     máquina.
   - **Pesquisador:** nunca recebe credencial de produção (já é regra em `docs/operations.md`).
9. **Rollback.** Republicar a release anterior **com revisão nova e maior**. A projeção recusa
   revisão regressiva de propósito; a regra já está documentada em `catalog-local-mvp.md`.
   - Para uma imagem problemática: `takedown.ts`.
   - Guarde as últimas releases e nunca apague objetos do R2 que alguma release ainda referencie.

## 6. Reconciliação do legado (para executar quando houver acesso)

**Contexto.** Em produção, `games` tem um UUID aleatório por jogo, `igdb_id` numérico e os dados
copiados do IGDB. Essas linhas são referenciadas por meses do clube, votos, progresso, finalizados,
favoritos, anotações, comentários e snapshots. A boa notícia é que **nenhuma dessas referências
precisa mudar.**

- `map-catalog.ts` só grava o par (`catalog_id` → `game_id` antigo) em `catalog_game_links`, com
  revisão 0.
- Na próxima projeção, `project_catalog_game` **atualiza a linha antiga no lugar**, com o mesmo
  UUID, usando os dados do CGDB.
- `igdb_id` é preservado, o que mantém funcionando os retratos de personagens.

**A regra de ordem.** Faça a ligação **antes** de ligar a busca do CGDB em produção.
- Se alguém buscar "Hades" antes da ligação, a projeção cria uma **segunda** linha `games`, com o
  UUID do CGDB.
- A partir daí, `map-catalog.ts` recusa a ligação ("Both app identities exist"), e seria preciso
  fundir registros à mão.

**Onde rodar.** Todas as consultas de análise rodam na **cópia restaurada** do dump de produção, que
o runbook (passo 1) já exige. Em produção, só a aplicação final.

### Checklist

**P0. Medir a produção (somente leitura).**
```sql
select pg_size_pretty(pg_database_size(current_database()));
select n.nspname, c.relname, pg_size_pretty(pg_total_relation_size(c.oid))
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'r' and n.nspname in ('public','auth')
order by pg_total_relation_size(c.oid) desc limit 20;
select count(*) as notas_com_imagem, pg_size_pretty(sum(octet_length(image_data_url)))
from game_notes where image_data_url is not null;
select count(*) as copias, pg_size_pretty(sum(octet_length(image_data_url)))
from cycle_note_snapshots where image_data_url is not null;
select count(*) as jogos_em_cache, count(igdb_id) as com_igdb_id from games;
```

**R1. Descobrir todas as colunas que apontam para `games`.** Esta consulta funciona antes e depois
das migrações pendentes.
```sql
select c.conrelid::regclass as tabela, a.attname as coluna
from pg_constraint c
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
where c.contype = 'f' and c.confrelid = 'public.games'::regclass
order by 1, 2;
```

**R2. Gerar a consulta de uso.** Este SELECT gera o texto do UNION, que você copia para o R3.
```sql
select string_agg(format('select %L as origem, %I as game_id from %s where %I is not null',
         c.conrelid::regclass || '.' || a.attname, a.attname, c.conrelid::regclass, a.attname),
       E'\nunion all\n')
from pg_constraint c
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
where c.contype = 'f' and c.confrelid = 'public.games'::regclass
  and c.conrelid <> 'public.catalog_game_links'::regclass;
```

**R3. Listar os jogos usados.** Cole o texto gerado no R2 no lugar indicado e exporte em CSV.
```sql
with usos as (
  /* colar aqui o resultado do R2 */
), por_jogo as (
  select game_id, origem, count(*) as n from usos group by 1, 2
)
select g.id, g.igdb_id, g.title, g.release_year,
       sum(p.n) as referencias, jsonb_object_agg(p.origem, p.n) as onde
from por_jogo p join games g on g.id = p.game_id
group by g.id
order by referencias desc;
-- exportar: \copy (<consulta acima em uma linha>) to 'prod-jogos-usados.csv' csv header
```

**R4. Conferências de qualidade.**
```sql
-- usados sem igdb_id (vão depender de título + ano)
-- [mesma CTE do R3] ... where g.igdb_id is null
-- títulos repetidos entre os usados (remake × original)
select lower(title), count(*) from games group by 1 having count(*) > 1;
-- meses do clube e o jogo de cada um (antes da migração: club_months; depois: club_cycles)
select m.month, g.title, g.igdb_id from club_months m join games g on g.id = m.game_id order by 1;
```

**R5. Casar com o CGDB.** É um script local a escrever, sem escrita em lugar nenhum. Para cada linha
do CSV, tente nesta ordem:
1. `igdb_id` → **slug do IGDB** (API do IGDB, `fields slug; where id = (…)`, com as credenciais
   `IGDB_CLIENT_*` que o app já tem) → Wikidata P5794 → QID → jogo do CGDB. Hoje 2.639 dos 2.649
   jogos do CGDB têm P5794 no cache.
2. Título normalizado + ano.
3. Apelidos (`aliases`) + ano.

O resultado classifica cada jogo em uma de quatro classes:
- **casado:** certeza alta (passo 1);
- **casado por título:** precisa de olho humano no Estúdio;
- **falta no CGDB:** o jogo existe no Wikidata, mas não foi admitido;
- **legado:** sem correspondência.

**R6. Completar o CGDB.**
- Admita os jogos "falta no CGDB" na fila, com prioridade máxima. Use o pedido ou expansão do
  Estúdio; o comando exato para admitir por QID **ainda está a definir**.
- Enriqueça e publique numa release antes da ligação.

**R7. Ligar.**
- Para cada par aprovado: `map-catalog.ts <catalog_id> <game_id_antigo>` (prévia), depois com
  `--apply`. Ensaie na cópia restaurada.
- Em seguida, rode o passo 6 da seção 5 para atualizar as linhas ligadas.

**R8. Verificar.**
- As contagens do R3 por origem são idênticas antes e depois (nenhuma referência mudou).
- `select count(*) from catalog_game_links` = número de pares aplicados.
- Nenhum `games.id` usado desapareceu.
- Teste visual: meses passados, ranking, perfil (favoritos) e diário.

**R9. Legado.**
- Jogos sem link continuam exatamente como estão, com dados e capas do IGDB
  (`images.igdb.com` continua no CSP).
- "Sem linha em `catalog_game_links`" **é** a marca de legado; não precisa de coluna nova.
- Os jogos em cache que nunca foram usados ficam onde estão. Não apague nada em produção.

## 7. Recomendação

**Agora, com menos de 50 pessoas e sem cobrança:**

1. **App:** continua no projeto Supabase atual. Se ele já for Free, fica no Free.
2. **CGDB:** um Postgres separado e gratuito.
   - **Neon Free:** 1 GB, religa sozinho, branches para ensaiar.
   - Alternativa equivalente: o 2º projeto Supabase Free, se a conta tiver a vaga.
   - Motivos:
     - isola a carga e o risco das publicações do banco com dados reais;
     - fica a 10–20 mil jogos do teto;
     - se perder, republica a partir da release.
3. **Mídia do CGDB:** Cloudflare R2, com saída gratuita. Os ~405 MB de hoje cabem 25 vezes nos
   10 GB grátis.
4. **Backup próprio do app** (o Free não tem):
   - um `pg_dump -Fc` diário, pelo pooler, agendado no GitHub Actions ou nesta máquina;
   - criptografado e enviado a um bucket privado do R2;
   - restauração de teste mensal.
5. **Worker de push:** a Vercel Hobby só agenda uma vez por dia. Use `pg_cron` + `pg_net` no próprio
   Supabase (disponíveis no Free) ou um agendador externo gratuito, chamando `/api/push/worker` com o
   `CRON_SECRET` a cada 1–5 min. Isso também gera a "atividade" que impede a pausa.
6. **Imagens em linhas:**
   - curto prazo: baixar os limites (por exemplo 300 KB por imagem de anotação, comprimida para
     WebP no cliente) e parar de duplicar a imagem no snapshot do ciclo, guardando só a referência;
   - médio prazo: Storage ou R2.
7. **Regiões:** a função da Vercel deve ficar na mesma região do Supabase (`gru1` se o projeto
   estiver em São Paulo), e o CGDB o mais perto possível dela.

**Custo:** US$ 0/mês. O trabalho estimado, em ordem:
1. exportador da release e upload ao R2 (2–3 dias);
2. script de publicação com staging e verificações (2 dias);
3. backup agendado (meio dia);
4. reconciliação do legado (1–2 dias depois do acesso).

**Quando mudar para o Supabase Pro (US$ 25/mês):** no que vier primeiro entre:
- **começar a cobrar** dos membros (nesse momento também é preciso a Vercel Pro, US$ 20);
- o banco do app passar de ~350 MB, ou 70% do teto;
- a saída de dados chegar perto de 5 GB por mês;
- precisar de backup gerenciado ou de PITR com garantia;
- uma pausa acontecer de fato.

No Pro, dá para trazer o CGDB para um schema `catalog` do mesmo projeto, fora da API exposta, e
desligar o Neon.

**DigitalOcean só entra se:**
- for preciso hospedar **jobs** do catálogo fora desta máquina (droplet de US$ 6–12); ou
- o Neon ficar pequeno e não se quiser o Pro (Postgres num droplet a ~US$ 7, ou gerenciado a
  ~US$ 15).

Não vale mover o app nem o frontend para lá.

### Perguntas para o Paulo

1. A produção está hoje no **Free ou no Pro**? Em qual **região**? Sua conta já usa projetos Free
   em outras orgs, o que ocupa a vaga do 2º projeto grátis?
2. Quando a cobrança deve começar? Isso define quando a Vercel Hobby deixa de ser permitida.
3. Aceita **Cloudflare** (R2) como fornecedor de imagens, ou prefere ficar só com Supabase e
   DigitalOcean (Spaces, US$ 5/mês)?
4. Neon ou 2º projeto Supabase para o CGDB?
5. Qual limite de imagem nas anotações faz sentido para o clube? Hoje vai até 1,5 MB por imagem e
   50 MB por pessoa.
6. Na reconciliação, qual é o critério de "legado aceitável": um mês de ciclo pode ficar com dados
   do IGDB para sempre?
7. Quem, além de você, terá acesso aos painéis (Supabase, Neon, R2, Vercel) e às credenciais de
   publicação?

## Fontes (lidas em 24/11/2026)

- Supabase: [pricing](https://supabase.com/pricing),
  [billing](https://supabase.com/docs/guides/platform/billing-on-supabase),
  [compute e disco](https://supabase.com/docs/guides/platform/compute-and-disk),
  [tamanho do banco](https://supabase.com/docs/guides/platform/database-size),
  [backups](https://supabase.com/docs/guides/platform/backups),
  [pausa do Free](https://supabase.com/docs/guides/platform/free-project-pausing) (conflito
  1 ano × 90 dias), [IPv4](https://supabase.com/docs/guides/platform/ipv4-address),
  [limites do Realtime](https://supabase.com/docs/guides/realtime/limits),
  [auto-hospedagem](https://supabase.com/docs/guides/self-hosting/docker).
- DigitalOcean: [droplets](https://www.digitalocean.com/pricing/droplets),
  [bancos gerenciados](https://www.digitalocean.com/pricing/managed-databases),
  [Spaces](https://www.digitalocean.com/pricing/spaces-object-storage),
  [banda](https://docs.digitalocean.com/platform/billing/bandwidth/),
  [regiões](https://docs.digitalocean.com/platform/regional-availability/). Não verificados: a
  retenção de backups e os preços de droplets Premium.
- [Neon](https://neon.com/pricing), [Aiven Free](https://aiven.io/docs/products/postgresql/concepts/pg-free-tier),
  [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/).
- Vercel: [Hobby](https://vercel.com/docs/plans/hobby), [termos](https://vercel.com/legal/terms),
  [cron jobs](https://vercel.com/docs/cron-jobs/usage-and-pricing), [preços](https://vercel.com/pricing).
- Repositório: `docs/deploy-runbook.md`, `docs/operations.md`, `docs/catalog-local-mvp.md`,
  `infra/catalog-db/*.sql`, `supabase/migrations/20261124180000_catalog_projection.sql`,
  `apps/web/src/lib/catalog.ts`, `apps/operations-worker/src/map-catalog.ts`.
