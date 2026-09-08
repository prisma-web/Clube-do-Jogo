# Clube do Jogo

Biblioteca pessoal e clubes independentes para escolher jogos, acompanhar progresso e conversar.
Esta versão usa catálogo próprio em PostgreSQL. IGDB não é chamada pelo runtime.

<details><summary>Monorepo e desenvolvimento local</summary>

- `apps/web`: Next.js, conta, clubes, biblioteca e loja.
- `apps/catalog-worker`: pesquisa por Codex CLI local, revisão e publicação separada.
- `apps/catalog-studio`: dashboard interna de catálogo, fila, proveniência e agente.
- `apps/operations-worker`: entrega de notificações com outbox/retries.
- `packages/catalog-*`: contratos, validação e fontes permitidas.
- `packages/product-core`: regras de produto testáveis.
- `infra/catalog-db`: schema e recuperação do catálogo.
- `supabase/migrations`: evolução incremental do banco existente do produto.

```bash
npm ci
harbor start clube-do-jogo/local
harbor start clube-do-jogo/auth
npm run db:local
```

A web fica em `http://127.0.0.1:43122`, Auth/API local em `54381`, banco do app em `54382`,
catálogo em `55482` e Studio em `43124`. Copie `.env.example` para `apps/web/.env.local` e use exclusivamente as
credenciais do Supabase **local**. Sem Supabase, a web oferece dados fictícios de demonstração.
O bootstrap é intencionalmente fixado nas portas locais e não executa recompensas históricas
específicas de participantes de produção.

</details>

<details><summary>Verificações e catálogo</summary>

```bash
npm test
npm run test:db
npm run test:api
npm run test:worker
npm run test:media
npm run test:portability
npm run test:billing
npm run test:e2e
npm run typecheck
npm run lint
npm run build
```

`test:api` cria fixtures identificadas no Auth/PostgREST local e as preserva para inspeção.
`test:db` aplica as migrations em transação e desfaz somente suas fixtures ao terminar.

Com `CATALOG_DATABASE_URL` configurada para o catálogo local:

```bash
npm run worker -- migrate
npm run worker -- seed
npm run worker -- pilot
npm run worker -- run 1
npm run worker -- recheck UUID
npm run worker -- status
npm run catalog:publish
node --experimental-strip-types infra/catalog-db/backup-local.ts
```

`seed` registra 100 identidades permitidas, não inventa fichas. `pilot` prepara o coorte rico de dez;
`run` usa login existente do Codex
CLI, sem API key. Candidatos precisam de evidência, limiar de confiança e revisão independente.
`catalog:publish` só aceita a revisão mais recente aprovada. Modelos podem discordar ou errar;
lacunas continuam vazias. Mídia requer manifesto de direitos e verificação dos bytes no storage.
Veja [o piloto rico](docs/catalog-pilot.md) e revise o primeiro canário no Studio antes dos demais.

O piloto de 100 fichas básicas já está preservado em `data/catalog/pilot-20260908.jsonl.gz`;
consulte o README dessa pasta antes de restaurar. `catalog:index` adiciona/prioriza identidades e
solicita atualização sem remover fichas existentes. Os testes adicionais exigem os ambientes locais
descritos em [operação](docs/operations.md); o teste de e-mail usa somente o Mailpit local.

O ranking padrão é `Jogaria = +1`, `Não = -1`, com empates densos. A fórmula anterior permanece
isolada em `apps/web/src/lib/ranking.ts`, ativável por `NEXT_PUBLIC_RANKING_FORMULA=legacy`.

</details>

<details><summary>Segurança e produção</summary>

O Supabase vinculado é produção com dados importantes. **Não executar reset, seed, bootstrap local
ou migrations sem reconciliar o histórico remoto e estabelecer backup recuperável.**

Papéis são por clube. Não use a antiga tabela global `user_roles` para conceder administração
de clubes. Os antigos RPCs administrativos foram aposentados. Ciclos têm UUID, snapshots por clube
e chaves mensais de compatibilidade. Trocar jogo com comentários exige iniciar outro ciclo.

Biblioteca pessoal é privada por padrão e não pertence ao clube. Notas privadas preservam o fluxo
legado de sincronização/base64 enquanto a decisão sobre imagens locais permanece pendente.

Compras reais ficam desabilitadas por padrão. Configure preço premium, fornecedor, direitos,
reembolsos, OAuth/SMTP/CAPTCHA, domínio e infraestrutura somente após homologação. A loja concede
temas de R$ 3 ao clube; grants dependem do webhook, nunca da página de sucesso. Não há AdSense
no lançamento inicial.

Veja [operação](docs/operations.md), [fact-check temporário](FACT_CHECK_LANCAMENTO.md) e
[estado da implementação](IMPLEMENTACAO_LANCAMENTO.md). O material legal é uma minuta,
não autorização para lançamento público.

</details>
