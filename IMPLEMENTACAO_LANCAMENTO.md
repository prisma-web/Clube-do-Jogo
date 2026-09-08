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
  Piloto real concluído: 100 fichas básicas publicadas após 133 candidatos/revisões (33 retidos para
  correção, 100 aprovados). Todos têm descrição e ano; três não têm plataformas confirmadas. Nenhum
  tem capa, screenshots, vídeo, nota agregada ou duração verificados: esses campos permanecem vazios.
  Pesquisa/revisão por IA não equivale a auditoria humana nem garante ausência de erros.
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
- Backup nativo de 2026-09-08 04:12 UTC restaurado: 100 identidades, 100 jobs, 133 candidatos,
  100 publicados e 100 versões; payloads publicados/evidências comparados. Export JSONL gzip v2
  restaurado em banco vazio, com comparação de todos os valores das nove tabelas e recusa de
  sobrescrever destino não vazio. O teste detectou e corrigiu perda de microssegundos no formato v1.
- Catálogo local: 10.484.759 bytes em 04:13 UTC, sem mídia; não extrapolar esse custo fixo de um banco
  pequeno como preço por jogo em escala. Candidatos coletados entre 01:57 e 04:11 UTC; não foi
  medida a cobrança/capacidade efetiva da conta CLI. Nenhuma compra de capacidade foi realizada.
- Checkpoint de testes: 19 unitários, typecheck e lint passaram; SQL cobre presentes de R$ 3,
  saída do comprador, chargeback, extensão premium e tolerância configurável. API real local
  verificou revogação imediata de JWT após logout consultando o registro de sessões.
- E2E funcional passou com dois clubes, convite através do login, backlog pessoal invariável,
  exportação própria e troca de conta no mesmo navegador sem dados residuais. Validação de seis
  temas em 375/1280 px e Axe passou na tela de clubes; isso não homologa todas as telas.
- Carga sintética local: entrada concorrente respeitou 10/50 membros; 50 leituras simultâneas
  tiveram p50 507 ms, p95 799 ms e máximo 824 ms; dez clubes independentes permaneceram isolados.
  Não é teste de capacidade de produção nem SLO contratado.
- Worker interrompido por SIGTERM libera lease para retry imediato; credencial de pesquisa não
  lê/publica fichas nem mídia. Teste usa CLI inerte e banco novo, sem request ao provedor.
- Transporte S3 testado no protocolo HTTP com assinatura e hashes entre dois buckets de fixture;
  homologação entre provedores cloud reais ainda não ocorreu.
- Nada aplicado no projeto Supabase vinculado/live; nenhum pagamento, push ou deploy externo acionado.
- Estado geral: implementação e homologação locais em andamento, NÃO conclusão do plano inteiro.

</details>

<details><summary>Decisões pendentes e limites desta execução</summary>

- Limite gratuito, preço/períodos premium, tolerância e política de reembolso: implementar configuração
  centralizada com defaults de desenvolvimento identificados; não publicar preços não aprovados.
- Imagens de notas: preservar o comportamento existente até decisão sobre sincronização.
- Tolerância premium implementada como configuração, com zero dias apenas em desenvolvimento;
  o período obrigatório para lançamento continua pendente de aprovação.
- Contratos/direitos de mídia, SMTP, OAuth, CAPTCHA, pagamento e infraestrutura cloud dependem de
  configuração externa. Preparar integrações e instruções locais sem acionar recursos de produção.
- Beta com pessoas reais e marketing aberto precisam ocorrer após homologação e deploy.

</details>
