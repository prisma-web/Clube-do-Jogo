# Clube do Jogo

Biblioteca pessoal e clubes independentes para escolher jogos, acompanhar progresso e conversar. O catálogo é próprio, em
PostgreSQL.

## Rodar localmente

```bash
npm ci
harbor start clube-do-jogo/fullstack
npm run db:local
```

A web fica em `http://127.0.0.1:43122`. Copie `.env.example` para `apps/web/.env.local` e use só as credenciais do Supabase
**local**. Sem Supabase, a web mostra dados fictícios de demonstração. Os outros comandos estão em `package.json`.
