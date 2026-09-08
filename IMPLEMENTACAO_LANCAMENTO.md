# Implementação local da versão pública

Branch: `feat/public-platform-monorepo`. Baseline preservado: `ac07edf`.
Escopo autorizado em 2026-09-07: implementar localmente todo o fact-check; decisões materiais e
operações externas ficam para a entrega final. Nenhuma operação sobre produção está autorizada.

<details><summary>Execução e evidências</summary>

- M0: código e migrations locais inventariados. Schema remoto, recuperação e configuração cloud
  permanecem pendentes porque esta execução é exclusivamente local.
- M1: monorepo npm workspaces implementado: web, catalog-worker, operations-worker e contratos/core/fontes compartilhados.
- Catálogo: IGDB desligada no runtime; índice curado de 100 jogos; pesquisa local via CLI autenticado,
  revisão independente, versões/proveniência, publicação separada e fila apenas para IDs permitidos.
  Lote real em andamento: o índice de 100 não significa 100 fichas concluídas. Mídia permanece ausente
  quando não existe base de uso; nunca substituída por afirmação de direitos não comprovada.
- Produto: clubes/convites/papéis, biblioteca pessoal separada, configurações, licenças de temas,
  premium pré-pago, moderação, bloqueio, solicitações de exclusão e exportação implementados localmente.
- Segurança: grants explícitos, RLS por clube e privacidade pessoal; RPCs globais antigas revogadas;
  MFA com enforcement no banco/API, redirects seguros, CAPTCHA configurável, limites transacionais.
- Ciclos: UUIDs, datas reais, duração/fuso configuráveis, histórico por clube e desfazer/refazer.
  Campos mensais antigos permanecem como chaves de compatibilidade; novas contribuições têm FK
  para o UUID do ciclo. Órfãos legados não são apagados e exigem reconciliação antes do deploy.
- Testes executados: lint/typecheck/build passaram em checkpoints anteriores; suíte continua sendo
  ampliada e será repetida ao final. Integração real com Auth/PostgREST local passou incluindo
  concorrência de convites/votos, privacidade, remoção, owner, snapshots, undo/redo e MFA/AAL2.
- Backup local restaurado e comparado: 100 identidades, 100 jobs, 43 candidatos, 18 publicados e
  18 versões no snapshot de 2026-09-08 02:55 UTC. JSONL com proveniência também exportado.
- Nada aplicado no projeto Supabase vinculado/live; nenhum pagamento, push ou deploy externo acionado.
- Estado geral: implementação e homologação locais em andamento, NÃO conclusão do plano inteiro.

</details>

<details><summary>Decisões pendentes e limites desta execução</summary>

- Limite gratuito, preço/períodos premium, tolerância e política de reembolso: implementar configuração
  centralizada com defaults de desenvolvimento identificados; não publicar preços não aprovados.
- Imagens de notas: preservar o comportamento existente até decisão sobre sincronização.
- Contratos/direitos de mídia, SMTP, OAuth, CAPTCHA, pagamento e infraestrutura cloud dependem de
  configuração externa. Preparar integrações e instruções locais sem acionar recursos de produção.
- Beta com pessoas reais e marketing aberto precisam ocorrer após homologação e deploy.

</details>
