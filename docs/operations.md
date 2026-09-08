# Operação da versão pública

Esta branch é local. Produção exige reconciliação de migrations, backup restaurável e homologação.

<details><summary>Ambiente e comandos</summary>

- `npm ci`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.
- `harbor start clube-do-jogo/local`: web em 43122 e PostgreSQL isolado em 55482.
- Catálogo: `CATALOG_DATABASE_URL=... npm run worker -- migrate`, depois `seed`, `run 1`, `status`.
- `node --experimental-strip-types infra/app-db/test-local.ts` reconstrói schema legado em transação,
  aplica as novas migrations e testa RLS/comércio. O rollback final preserva o banco local de catálogo.
- `apps/catalog-worker/src/publish.ts <candidateId>` publica somente candidato aprovado, com
  credencial exclusiva do publicador. Research não recebe essa credencial.
- Vercel: configurar Root Directory `apps/web`, instalar dependências do workspace e manter acesso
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

</details>

<details><summary>Fontes técnicas consultadas</summary>

- [Transações PostgreSQL](https://node-postgres.com/features/transactions).
- [Integridade S3](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/s3-checksums.html).
- [Codex não interativo](https://developers.openai.com/codex/noninteractive/), junto ao `codex exec --help`
  instalado. O executor usa CLI autenticado, sem API key, com ambiente restrito e sandbox read-only.
- Documentação instalada do Next 16.2.12: route handlers, dynamic routes e proxy.

</details>
