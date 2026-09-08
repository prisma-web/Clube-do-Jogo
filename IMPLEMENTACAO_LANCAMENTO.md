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
- Enriquecimento v4: schema relacional rico, proveniência por campo, candidatos de mídia/direitos,
  vídeos embeddable, execuções do agente e métricas foram adicionados por migrations locais aditivas.
  O coorte fixo de dez está separado dos outros 90. `Catalog Studio` em loopback oferece catálogo,
  fila, prioridade, controle dos workers, revisão/edição humana, cobertura, fontes e modelo/effort/CLI.
  IGDB e RAWG estão bloqueados também como origem de mídia; nada é baixado na etapa de pesquisa.
  Hades foi o canário real: pesquisa e revisão adversarial executadas com `gpt-5.6-sol`/`high`, 23
  evidências, três mídias candidatas (duas `needs_permission`, uma Commons permitida), um trailer e
  nenhuma duração inventada. O parecer automático foi limpo após oito URLs; publicação aguarda decisão
  humana. Os outros nove permanecem em fila. Três falhas preliminares de JSON Schema foram preservadas
  em `agent_runs`; não chegaram à inferência e orientaram o contrato final.
- O padrão para as próximas execuções mudou para `gpt-5.6-luna`/`high`; o histórico de Hades continua
  corretamente atribuído a `gpt-5.6-sol`/`high`. O Studio agora possui ficha editorial legível, preview
  autenticado de imagens sem persistência local, galeria, trailer, inspector de decisão e JSON avançado.
  Openverse e sites oficiais do coorte foram adicionados como fontes condicionais; licença por ativo
  continua obrigatória e nenhum dos nove jobs foi iniciado. A integração trata falha de fonte como
  não bloqueante; na checagem local de 08/09/2026, o endpoint do Openverse não respondeu em 20 s,
  enquanto as fontes Wikimedia permaneceram operacionais.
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
  O snapshot portátil v3 agora inclui também coortes, execuções, coletas, eventos e todas as tabelas
  ricas; restauração local comparou integralmente 26 tabelas e se autolimpou.
- Catálogo local: 10.484.759 bytes em 04:13 UTC, sem mídia; não extrapolar esse custo fixo de um banco
  pequeno como preço por jogo em escala. Candidatos coletados entre 01:57 e 04:11 UTC; não foi
  medida a cobrança/capacidade efetiva da conta CLI. Nenhuma compra de capacidade foi realizada.
- Checkpoint do enriquecimento: 25 testes de regras/contratos e typecheck passaram; o teste isolado
  do worker também passou após o crash, incluindo limpeza do banco efêmero e zero requests reais.
  A suíte SQL existente cobre presentes de R$ 3,
  saída do comprador, chargeback, extensão premium e tolerância configurável. API real local
  verificou revogação imediata de JWT após logout consultando o registro de sessões.
- E2E funcional passou com dois clubes, convite através do login, backlog pessoal invariável,
  exportação própria e troca de conta no mesmo navegador sem dados residuais. Validação de seis
  temas em 375/1280 px e Axe passou na tela de clubes; isso não homologa todas as telas.
- Carga sintética local: entrada concorrente respeitou 10/50 membros; 50 leituras simultâneas
  tiveram p50 341 ms, p95 480 ms e máximo 494 ms na rodada mais recente; dez clubes independentes permaneceram isolados.
  Não é teste de capacidade de produção nem SLO contratado.
- Worker interrompido por SIGTERM libera lease para retry imediato; credencial de pesquisa não
  lê/publica fichas nem mídia. Teste usa CLI inerte e banco novo, sem request ao provedor.
- Transporte S3 testado no protocolo HTTP com assinatura e hashes entre dois buckets de fixture;
  homologação entre provedores cloud reais ainda não ocorreu.
- Teste completo de mídia local passou: upload com hash, publicação, preview sem mutação, retirada,
  retry sem versões duplicadas, atualização da projeção legada preservando seu backlog e recusa de
  reupload. CDN tem contrato de webhook preparado, ainda sem provedor real homologado.
- Webhook HTTP local passou com assinatura, adulteração recusada, duplicidade concorrente,
  reembolso e recompra. Evento tardio de compra antiga não desativa licença nova. Stripe real,
  checkout externo e regras de reembolso parcial continuam sujeitos à homologação/política.
- Piloto portátil preservado também em `data/catalog/pilot-20260908.jsonl.gz` (131 KB), sem
  dados pessoais. Não confundir snapshot de código com backup operacional contínuo.
- Auditoria do piloto encontrou metadados de execução autodeclarados nas primeiras rodadas:
  126/133 candidatos e 95/100 fichas publicadas declaram `gpt-5`/`GPT-5`, sem confirmação do
  controlador. O worker foi corrigido para registrar modelo configurado/ingestão real. Os registros
  históricos foram preservados e rotulados no README do snapshot; não fundamentam custos ou
  reprodutibilidade. Isso não equivale a correção retroativa nem auditoria humana de todas as fichas.
- Nada aplicado no projeto Supabase vinculado/live; nenhum pagamento, push ou deploy externo acionado.
- E2E adicional passou com confirmação de e-mail preservando `next`, recuperação em navegador
  desautenticado, troca de senha, exigência de nonce em sessão com 25h e login com a nova senha.
  Mensagens ficam no Mailpit local. OAuth externo e CAPTCHA real não foram homologados.
- Ciclos foram verificados nas duas transições de horário de verão de Nova York: sete dias de
  calendário correspondem a 167/169 horas, sem alterar artificialmente a hora local de término.
- Métricas diárias agregadas contam contas, clubes, entradas, votos e compras, sem IDs/IPs/conteúdo.
  Não são usuários únicos ou funil por coorte. Consultas operacionais e alertas não têm dashboard cloud.
- Reembolso parcial assinado entra em fila privada idempotente de revisão, sem revogar o presente
  inteiro por inferência. A política e a resolução operacional final continuam pendentes.
- Pesquisa e publicação têm daemons/roles separados sob Harbor; aprovação limpa pode chegar ao
  aplicativo sem execução manual por lote. O publicador não pesquisa e o pesquisador não publica.
  Credenciais dedicadas não-superuser e agenda/uptime fora desta máquina ainda exigem deploy.
- A busca acompanha o estado do jogo solicitado e atualiza resultados após publicação, sem
  reenviar o job automaticamente em falhas de rede. Atualizações ficam suspensas na aba oculta.
- Estado geral: entrega local consolidada; NÃO é conclusão do plano inteiro nem liberação para
  marketing. As entradas e homologações externas abaixo continuam bloqueadoras do lançamento.
- Verificação final: cinco E2E passaram juntos; build compilado, lint/typecheck, testes SQL/API,
  worker, mídia, portabilidade e webhook HTTP passaram. Auditoria npm de dependências de produção:
  zero vulnerabilidades reportadas nesta execução. CI foi configurado, não executado no GitHub.

</details>

<details><summary>Entradas necessárias do responsável para liberar os pontos externos</summary>

1. **Regras comerciais:** confirmar 10 membros gratuitos incluindo o criador (ou 8), preço premium,
   períodos de 1/3/6/12 meses, duração da tolerância e ações permitidas quando o clube excede limites.
   Temas permanecem na decisão já aprovada: R$ 3 por licença do clube. Aprovar reembolso integral,
   parcial e chargeback; a integração preparada usa Stripe, ainda sem homologação real.
2. **Regras de uso:** confirmar ciclos de 30 dias por padrão, faixa 7–90, transição manual/fuso,
   quem pode convidar e biblioteca privada por padrão. Confirmar se “imagens locais” proíbe a
   sincronização base64 legada ou apenas adia Supabase Storage. Nenhuma imagem foi migrada para cloud.
3. **Infraestrutura:** escolher região/host do app, PostgreSQL do catálogo separado e storage
   S3-compatible, orçamento e limites. Supabase + R2 continua uma direção, não uma contratação.
   Criar logins restritos, buckets separados público/privado, retenção/backup externo, restauração
   em staging, monitoramento e agenda dos workers. Revalidar preços antes de contratar.
4. **Conta e comunicação:** domínio canônico HTTPS, SMTP/transacional, URLs permitidas de callback,
   credenciais Google/Discord, CAPTCHA e VAPID. Configurar tudo em staging e homologar; o callback
   local foi testado, mas isso não comprova configuração de serviços externos.
5. **Catálogo/mídia:** aprovar fontes e precedência, campos mínimos, confiança/encaminhamento humano,
   política de atualização, limites de disco/microbatch e SLO enquanto o worker estiver offline.
   Providenciar/verificar base de uso de capas/screenshots/vídeos, atribuição e canal de takedown.
   O piloto tem lacunas explícitas e metadados de execução legados não verificados; não prometer
   equivalência de cobertura ou SLA com IGDB/RAWG. A rotina de curadoria permite adicionar IDs à
   lista, priorizar e atualizar sem abrir pesquisas arbitrárias ao público.
6. **Privacidade e responsabilidade:** identificar responsável/canal de suporte, público/faixa
   etária, retenção, exclusão/anônimização, obrigações financeiras e textos finais de termos e
   privacidade. O app registra solicitação de exclusão e exporta dados; exclusão irreversível não
   será executada sem política aprovada. As páginas legais atuais são minutas.
7. **Produção existente:** autorizar uma etapa separada para inventário remoto, backup restaurado,
   reconciliação de migrations/IDs/mídias antigas, escolha do owner legado e ensaio sobre cópia
   representativa. Só depois aplicar migrações progressivas, comparar contagens e liberar tráfego.
   Não restaurar o piloto sobre o banco social nem executar os bootstraps locais no projeto live.
8. **Beta e lançamento:** disponibilizar grupos reais para homologação, aprovar SLO/cobertura e
   experiência visual, configurar suporte/alertas, exercitar incidentes e rollback em staging e
   aprovar materiais de marketing. AdSense continua fora do lançamento inicial.

Nenhum desses itens autoriza automaticamente contratar serviços, enviar mensagens externas, cobrar,
alterar produção ou publicar a branch. Recebidas as decisões/configurações, a continuação é:
staging → homologação de integrações/recuperação → migração reconciliada → beta → lançamento.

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
