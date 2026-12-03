# Refino LLM

O refino automático continua no worker. Este fluxo adicional registra auditoria, revisão visual e propostas em `.local/catalog-mvp/review/`, sem alterar `catalog.json`. Só o worker deve baixar, validar e aplicar mídia sob seu lock. `approved` significa recomendação revisada, não aplicação.

<details><summary>Lote fechado dos 649 novos jogos por plataforma</summary>

**Modo noturno autorizado em 04/10:** Harbor usa `--no-llm --stop-at
2026-10-05T06:00:00-03:00`. Executa somente coleta e refino automático V3; não inicia
revisão LLM nem aplicação de propostas LLM. Para ao drenar o trabalho elegível ou atingir
o horário absoluto, sinalizando o worker para encerrar e salvar seu estado. Reiniciar após
esse prazo não inicia trabalho. Não há supervisão por prompts agendados. `automatic_processed`
não afirma revisão visual: `unreviewed` conserva os IDs pendentes. Erros de recursos continuam
interrompendo com checkpoint. O fluxo completo abaixo só volta com nova autorização explícita.

`platform-cohort.mjs --prepare` congela uma única vez os 649 UUIDs/QIDs que estavam
`index-only` no relatório original `platform-coverage.json`. O manifest é
`.local/catalog-mvp/platform-cohort-649.json`; não deve ser recriado a partir de um relatório atualizado.
Sem `--execute`, o comando apenas informa o plano. O executor persistente é Harbor
`clube-do-jogo/catalog-cohort`; não rodar junto de `catalog-rollout` ou `catalog-review`.

O coordenador coleta/refina serialmente até dez jogos, executa Refino LLM visual com o provedor
escolhido (`--provider`/`--model`; em 04/10 foi `gpt-5.6-luna`, `high`, pela conta Codex CLI),
concorrência 1, e aplica decisões validadas
antes do próximo microbatch. Não usa API paga. Mantém heap 256 MB dos workers e guardas
de 1 GB de disco e 1,5 GB de RAM. O checkpoint `platform-cohort-state.json` registra fase,
ID atual, tentativas e erros. Falhas de recursos/modelo/cota interrompem com estado preservado;
retomada deve ser feita pelo Harbor após diagnóstico, nunca com um mutador duplicado.

`review-batch.mjs` e `apply-review-batch.mjs` aceitam `--ids-file CAMINHO` com
`{schema:1,games:[{id,qid}]}`. Filtram antes do limite e conferem identidade contra o catálogo;
decisões da fila antiga não são aplicadas por esse lote. Preservam as mesmas validações de
fingerprint, evidência visual, URL e identidade. Aplicação ocorre sem coletor simultâneo.

`processed` significa término das passagens, não garantia de mídia completa ou de 649 fichas
ready. A supervisão deve auditar readiness, decisões obsoletas/rejeitadas, candidatos que falharam
na aplicação e lacunas. `partial` preserva jogos sem conteúdo ou sem revisão; tentativas de refino
registradas não se repetem automaticamente. `incomplete` continua sendo limitação documentada,
nunca correção fictícia. Retries de coleta respeitam o horário gravado e podem exigir nova retomada.

</details>

<details><summary>Uso e contrato</summary>

```sh
node scripts/catalog-mvp/review.mjs audit --limit 1500
node scripts/catalog-mvp/review.mjs sheets --limit 1500
node scripts/catalog-mvp/review.mjs export --limit 1500 --count 10
node scripts/catalog-mvp/review-llm.mjs --input CAMINHO_DO_BATCH
node scripts/catalog-mvp/review-llm.mjs --input CAMINHO_DO_BATCH --provider claude --model sonnet --execute
node scripts/catalog-mvp/review.mjs import --input REVISOES_EXTERNAS.json
node scripts/catalog-mvp/review-batch.mjs --limit 10000 --target-media-version 3
node scripts/catalog-mvp/review-batch.mjs --limit 10000 --target-media-version 3 --execute
```

`--dir` ou `CATALOG_LOCAL_DIR` seleciona a base. `--id UUID` repetido restringe audit/export/sheets. `--limit` seleciona os primeiros jogos já ordenados na base (não remove os demais). `--all` exporta também jogos sem pendências relevantes. Exportações repetidas preservam arquivos; o audit derivado é atualizado. Por padrão, qualquer revisão concluída deixa a fila até o conteúdo mudar, evitando loops de pesquisa. `--retry-incomplete` inclui novamente decisões `incomplete` ou `proposed` quando houver motivo para uma nova investigação.

`--populated` seleciona jogos com imagem ou descrição antes de aplicar o limite, excluindo itens apenas enfileirados. `--target-media-version 3` seleciona os que já finalizaram aquela versão de refino automático. O orquestrador `review-batch.mjs` sempre usa ambos e inclui também jogos sem lacunas para inspeção visual. Reserva IDs para impedir sobreposição, executa em série por padrão e aceita `--concurrency 2` explicitamente; não admite mais que dois. `--max-batches` limita chamadas (padrão 200). Retoma pelos resultados imutáveis existentes; `incomplete` também sai da fila. `batch-checkpoint.json` registra andamento, lotes e erros; um lock impede dois orquestradores. Mudanças concorrentes de conteúdo adiam o lote; erro de quota/modelo/recursos interrompe novos lotes. O processo termina quando drena os elegíveis atuais: se o coletor terminar outros depois, rode novamente. O limite 10000 inclui todos os preenchidos da lista atual, inclusive fichas em revisão além da posição 1500; a meta de 1500 ready não exige cortar as demais identidades.

Para reavaliar decisões já concluídas após melhorar o prompt, use export `--force-review --id UUID` explicitamente. Isso preserva o histórico anterior. Aplicações registradas em `provenance.llmRefinement` com fingerprint de saída igual ao conteúdo atual não entram novamente na fila apenas porque o patch mudou a mídia.

O lote exige revisão visual (`--require-visual` no export): uma decisão baseada somente em fontes não satisfaz essa etapa. É necessário `visualInspected: true` acompanhado de evidência visual. `processed` conta decisões registradas; `visuallyReviewed` conta inspeções declaradas com evidência. Se uma execução não inspecionar algum jogo, ele fica explicitamente pendente/deferido, sem repetir no mesmo processo. Com dois slots, o slot ocioso espera dois segundos enquanto o outro mantém jogos reservados/execução ativa, permitindo absorver jogos que o rollout termine nesse intervalo. Ambos encerram quando não há elegíveis nem trabalho reservado/ativo.

Para concluir a coleta e o refino automático antes/durante o Refino LLM:

```sh
node --max-old-space-size=256 scripts/catalog-mvp/refine-batch.mjs --target-ready 1500
node --max-old-space-size=256 scripts/catalog-mvp/refine-batch.mjs --target-ready 1500 --execute
```

Esse controlador alterna coleta de até dez jogos com refino de até vinte jogos preenchidos, até alcançar 1.500 fichas ready e tentar o refino da versão atual em todos os preenchidos. Não amplia a lista de identidades: ela deve já conter jogos suficientes. Um worker é executado por vez, com heap de 256 MB e mínimos de 1,5 GB RAM disponível/1 GB disco. Pare um coletor anterior entre lotes; o controlador recusa um `worker.lock` existente e não o apaga. `refine-batch.json` preserva IDs/fingerprints/tentativas; cada refino chama `build refine --id` porque a API atual só permite um ID explícito por comando. Isso evita refinar itens vazios ou repetir falhas da versão atual. `Stopped` é retomável; falhas definitivas da mesma ficha ficam contadas em `failedRefinement`, sem ciclo infinito. Erros/interrupções produzem checkpoint; execute novamente para retomar. O script não escreve `catalog.json` diretamente.

A versão automática 3 consulta candidatos de trailer em acervos mesmo quando já encontrou cinco screenshots na Steam. Isso corrige uma interrupção prematura da busca: galeria completa não implica trailer encontrado. As imagens existentes continuam preservadas quando não precisam de alteração.

Para lotes que precisam sobreviver ao encerramento do turno, use os ambientes Harbor `clube-do-jogo/catalog-rollout` e `clube-do-jogo/catalog-review`, após `status`, `inspect` e `plan start`. Eles executam os comandos acima com heap de 256 MB; o segundo usa o provedor `claude` com `claude-opus-5-5`/high, concorrência 1 e teto de US$ 3 por lote (até 04/10 era Luna/high pela conta Codex, concorrência 2). Não inicie também os comandos manuais: são alternativas para o mesmo executor. Os ambientes não têm autostart nem reinício automático. Confira checkpoint **e PID vivo**, pois um checkpoint `running` pode sobreviver a um processo interrompido. Retome o revisor se ele drenar antes da coleta terminar. Locks só são recuperados após confirmar PID morto.

Após concluir o rollout, aplique os resultados revisados pelo worker:

```sh
node scripts/catalog-mvp/apply-review-batch.mjs --limit 10000
node scripts/catalog-mvp/apply-review-batch.mjs --limit 10000 --execute
node scripts/catalog-mvp/review.mjs audit --populated --limit 10000
```

O aplicador seleciona a decisão mais recente por jogo, rejeita fingerprints obsoletos antes de mutar, respeita o lock do worker e recusa execução durante rollout. `review/apply-state.json` registra resultados; entradas idênticas já aplicadas são idempotentes e tentativas falhas não repetem indefinidamente. Cada URL nova passa por download/identidade/decodificação antes de entrar no catálogo. Trailer `proposed` pode conter título aproximado ou `title: ""` quando desconhecido: o aplicador consulta oEmbed e valida a identidade pelo título real; `approved` exige título preenchido e também correspondência com o título revisado. Isso não equivale a comprovar reprodução.

Se um resultado bruto existente foi rejeitado por um validador posteriormente corrigido, `node scripts/catalog-mvp/recover-review.mjs --run CAMINHO_DO_RUN` revalida sem nova chamada LLM. Com `--execute`, grava outro sidecar imutável, sem aplicar mídia. Exige execução CLI registrada, identidades originais do manifest e fingerprints ainda atuais; preserva o erro original e a proveniência da recuperação. Não use para reaproveitar revisões obsoletas.

O runner e a recuperação isolam decisões com URL de candidato inválida em `rejectedDecisions`, sem relaxar HTTPS, reescrever aprovação ou descartar as demais decisões válidas. A decisão inteira rejeitada permanece no resultado bruto; seu jogo não conta como revisão concluída e fica deferido no lote atual. Identidade, fingerprint, estrutura ou evidência inválida continuam sendo erros, não são convertidos em aprovação. O prompt pede trailers YouTube HTTPS; arquivos de vídeo externos podem ser pistas em notas, mas não trailers aplicáveis pelo contrato atual.

Contact sheets mostram até seis jogos por página, cada um com capa e cinco screenshots locais. O manifest associa posição, UUID, fingerprint e disponibilidade dos arquivos. Gerar uma imagem não constitui revisão visual; isso só é registrado depois que uma pessoa ou LLM efetivamente a inspeciona.

Audit distingue ausência de capa, orientação horizontal, resolução baixa, galeria menor que cinco, duplicatas por URL, trailer ausente/ambíguo e metadados incompletos. `trailer_playback_unverified` isoladamente é verificação técnica. As demais pendências depois de uma tentativa automática são candidatas a Refino LLM, não prova de que a IA resolverá. Ausência de trailer histórico pode terminar em `incomplete`, documentada como `no_candidate` na nota.

Uma revisão importada tem esta forma:

```json
{
  "schema": 1,
  "decisions": [{
    "gameId": "UUID_DO_JOGO",
    "fingerprint": "HASH_DO_EXPORT",
    "status": "incomplete",
    "note": "no_candidate: não encontrei trailer verificável da edição original",
    "visualInspected": true,
    "reviewer": {"kind": "llm", "name": "Codex CLI", "model": "MODELO_REAL", "effort": "high", "executionId": "ID_REAL"},
    "evidence": [{"kind": "visual", "source": "/caminho/contact-sheet.webp", "note": "Capa corresponde ao título; três screenshots visíveis"}],
    "proposals": {}
  }]
}
```

Estados: `proposed` candidato ainda pendente de validação; `approved` recomendação revisada; `incomplete` pesquisa/revisão insuficiente; `dismissed` correção desnecessária. Evidências são `source`, `visual` ou `playback`. Propostas aceitam somente `cover`, `gallery` (até cinco únicas) e `trailer`. Cada candidato exige `url`, `source`, `note`; trailer também `title`. URLs propostas são HTTPS, mas o worker ainda deve executar suas defesas DNS/SSRF, decodificação, deduplicação e confirmação de identidade antes de aplicá-las.

Uma melhoria parcial também é `proposed`: encontrar trailer quando ainda falta a quinta screenshot não exige `incomplete`. Pendências remanescentes ficam na nota. URL de trailer descoberta normalmente fica proposta para o worker confirmar título/identidade; `approved` exige título exato confirmado. O prompt orienta essa distinção, mas o aplicador continua ignorando propostas de decisões `incomplete` até serem revisadas, sem reinterpretar aprovação. Novas exportações incluem `previousReview` como pista falível para reavaliar decisões anteriores sem perder URLs já descobertas.

`galleryMode` é `append` por padrão; `replace` só passa com `approved`, inspeção visual e 1–5 candidatos, cada um sustentado por evidência visual que cite exatamente sua URL ou página de origem. A aplicação deve preservar histórico e só trocar a galeria depois de validar o lote inteiro. IGDB, RAWG e seus CDNs são proibidos no prompt e rejeitados nos URLs de propostas; fanart não pode ser apresentada como material oficial.

As decisões preservam fingerprint dos campos revisados. Alterações concorrentes no catálogo invalidam a revisão; mudanças em contadores/agendamento não. O histórico é imutável em `decisions-TIMESTAMP-UUID.json`. Auditorias subsequentes mostram revisões obsoletas explicitamente.

</details>

<details><summary>Provedores, modelo e limites (atualizado 24/11/2026)</summary>

O runner só chama um modelo com `--execute`. `--provider` (ou `CATALOG_LLM_PROVIDER`) escolhe o executor:

- `codex` é o padrão do trabalho em lote: `gpt-6-luna`, effort `high`, pela assinatura ChatGPT.
- `auto` tenta o Codex e só recorre ao Claude Code quando o Codex está sem cota ou não está
  instalado. Erro de schema, prompt ou validação não aciona o fallback. O modelo do fallback é
  `claude-fable-5-2` (janela semanal própria na assinatura); troque com `CATALOG_FALLBACK_MODEL`
  ou passando um modelo Claude em `--model`. `execution.json` registra o provedor que de fato
  respondeu, `fallbackFrom` e `fallbackReason`.
- `claude` roda só o Claude Code. `--model` aceita o ID completo ou os apelidos `fable`, `opus`,
  `sonnet`, `haiku` (`claude-fable-5-2`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`).
- `anthropic-api` é API paga por chave: só roda quando escolhido pelo nome, nunca pelo `auto`.

Um nome de modelo Claude nunca é enviado ao Codex, nem o contrário (`model_provider_mismatch`).
`--effort` vai de `low` a `max` (padrão `high`). Falha de cota/capacidade (`capacity_exhausted`)
fora do `auto` interrompe o lote.

| Provedor | Como executa | Credencial | Custo registrado |
|---|---|---|---|
| `claude` | Claude Code headless: `claude -p --safe-mode --output-format json --json-schema …`, ferramentas só `Read`, `WebSearch`, `WebFetch` (`WebFetch` bloqueado para igdb.com/rawg.io), `--permission-mode dontAsk`, sem sessão persistida, cwd = pasta do run. As contact sheets não são anexadas: o prompt dá o caminho absoluto para `Read` e pede citação pelo caminho relativo. `--budget-usd` vira `--max-budget-usd`. | Conta Claude local (o ambiente filho recebe só PATH/HOME/LANG/TMPDIR/config; nunca `ANTHROPIC_API_KEY`). | `total_cost_usd` informado pelo Claude Code (preço de lista; numa assinatura é nocional e o limite real é a cota do plano). |
| `anthropic-api` | Messages API via `fetch` com streaming SSE: imagens base64, `output_config.format` com o mesmo JSON schema, `effort`, ferramentas de servidor `web_search`/`web_fetch` (`_20260209`; Haiku usa as variantes básicas) com `blocked_domains` IGDB/RAWG, retomada de `pause_turn`, `fallbacks: "default"` em Opus/Sonnet. `anthropic-version: 2026-10-21`. | `ANTHROPIC_API_KEY` (falha explícita se ausente). | Estimado por preço de lista a partir de `usage` (+ US$ 10/mil buscas). |
| `codex` (padrão) | `codex exec` com a conta ChatGPT, somente leitura, busca web ao vivo, schema de saída e imagens anexadas. Cota esgotada até 05/12/2026. | Conta Codex. | Não informado (plano). |
| `auto` | `codex`; em falta de cota ou de binário, `claude` com o modelo de fallback. | As duas contas locais. | O do provedor que respondeu. |

Cada execução aceita 1–10 jogos, gera contact sheets, exige JSON estruturado e é validada por
`normalizeResult`/`validateDecision` independentemente do provedor. `review/runs/TIMESTAMP-UUID/`
guarda `prompt.txt`, `schema.json`, contact sheets, `raw-result.json` (saída bruta), `decisions.json`
e `execution.json` com provedor, modelo, effort, horários, uso normalizado (`inputTokens`,
`cachedInputTokens`, `outputTokens`), `webToolCalls`, `costUsd`/`costBasis` e erro. O revisor gravado é
`Claude Code`, `Anthropic API` ou `Codex CLI`, com o ID real da execução. Mínimos de 1,5 GB de RAM e
1 GB de disco; timeout padrão 10 min (máx. 30; `review-batch` usa 15).

`--pilot-dir PASTA` grava o run dentro dessa pasta e **não** cria sidecar em `review/`: serve para
comparar modelos sem afetar a fila nem a aplicação. `--blind` remove `previousReview` do prompt.
`pilot.mjs` automatiza o piloto (`review`, `synopsis`, `compare --check-urls`); ver
`docs/catalog-local-mvp.md`.

**Caminhos portáveis.** Todos os caminhos gravados dentro da pasta de dados são relativos a ela
(`review/runs/…/contact-sheets/covers-001.webp`, `covers/<id>.webp`, `platform-cohort-649.json`).
Digests de decisão e chaves de `apply-state.json` são calculados sobre a forma portável das
evidências, de modo que arquivos antigos com caminhos absolutos de outra máquina continuam
reconhecidos. `migrate-portable-paths.mjs [--execute]` converteu os arquivos existentes uma vez
(idempotente; recusa rodar com qualquer lock de executor). Saídas brutas do modelo (`raw-result.json`,
`prompt.txt`), logs e backups ficam como foram gravados.

</details>
