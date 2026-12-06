# Sinopses bilíngues (pt-BR e inglês)

Decisão do responsável pelo produto (23/11/2026): toda ficha deve ter sinopse nos dois idiomas,
português do Brasil e inglês, guardadas lado a lado. Um idioma nunca substitui o outro.

- Código: `scripts/catalog-mvp/synopses.mjs` (modelo de dados e regra de exibição) e
  `scripts/catalog-mvp/synopsis-i18n.mjs` (migração, geração, revisão e status).
- Revisão: Estúdio local (`/mvp/game/<id>`) e a mesma linha de comando.
- Testes: `scripts/catalog-mvp/synopses.test.mjs`, incluídos em `npm run test:catalog-mvp`.

## Regra de exibição no app

1. Se existe sinopse pt-BR com status `approved`, o app exibe a pt-BR.
2. Caso contrário, o app exibe o texto original coletado da fonte, no idioma em que foi coletado,
   desde que não tenha sido rejeitado.
3. Caso contrário, a ficha fica sem sinopse e deixa de estar `ready`, como acontecia antes.

Rascunhos (`draft`) nunca aparecem no app. Um texto em inglês gerado também nunca aparece: quando o
original é português, o original é o que o app mostra.

A regra está implementada em três lugares, cobertos por teste de paridade:

- `displaySynopsis` em `synopses.mjs`;
- `fileCatalogDescription` em `apps/web/src/lib/file-catalog.ts`, usada pela projeção do app;
- `displaySynopsis` em `studio-model.ts`.

O campo legado `description` continua no snapshot. Ele é sempre igual ao texto exibido, então
leitores antigos continuam funcionando. Fichas sem `synopses` exibem `description` sem mudança.

Quando o texto exibido muda (aprovação, revogação ou edição de um texto aprovado), `revision` é
incrementada. Assim a projeção em `games` aceita a atualização.

## Modelo de dados

```text
game.synopses = {
  schema: 1,
  original: "en" | "pt-BR",           // idioma do texto coletado da fonte
  languages: { "pt-BR"?: Entry, en?: Entry },
  replaced?: Entry[],                  // textos substituídos pelo coletor (nada é descartado)
}
```

Campos de cada `Entry`:

- `text` e `language`.
- `kind`: `verbatim_extract` (copiado da fonte) ou `original_rewrite` (redação própria).
- `status`: `draft`, `approved` ou `rejected`. `approvedBy` vale `collector`, `catalog-pilot-review`,
  `studio` ou `cli`.
- `source`: `url`, `license`, `attribution`, `history` e `method`. Para uma reescrita, registra a
  fonte dos fatos usados.
- `basedOn`: `language` e `textSha256` do texto de referência. Permite detectar que a referência
  mudou depois da geração.
- `llm`, só em textos gerados: `provider`, `model`, `effort`, `runId`, `generatedAt`, `confidence`,
  `notes`, `words`, `trigramOverlap` e `flags`.
- `detection`: como o idioma de um texto coletado foi decidido (heurística e confiança).
- `review`: `by`, `at` e `note`. Uma edição também grava `edited: true` e `editCheck`.

**Fingerprint do Refino LLM.** O fingerprint cobre o texto original coletado, não o texto
exibido. Por isso aprovar uma pt-BR não torna obsoletas as decisões de mídia.

**Trilha de auditoria.** Toda gravação é registrada em `<dados>/synopses/audit.jsonl`: migração,
rascunho gerado, aprovação, rejeição, edição e reversões. Edições guardam o texto anterior.

**Concorrência.** Toda gravação segue o mesmo protocolo do coletor:

1. adquire `worker.lock`;
2. relê o `catalog.json`;
3. grava de forma atômica.

Se o coletor estiver rodando, a operação é recusada (`catalog_worker_busy`) e nada é gravado.

## Migração (executada em 23/11/2026)

Antes da migração foi gerado o checkpoint
`code/.local/catalog-checkpoints/pre-bilingual-synopses-20261123-170131.tar.gz`. Ele contém o
diretório de dados sem `cache/`, `covers/` e `screenshots/`. A mídia não foi alterada e está no
checkpoint `pre-portable-paths-20261123-160806` do mesmo dia.

O texto existente de cada ficha passou a ser o original, no idioma detectado. A detecção usa a mesma
heurística de palavras frequentes do Estúdio.

| Resultado | Fichas |
|---|---:|
| Migradas | 2.098 |
| Original em inglês | 1.684 |
| Original em português | 414 |
| Sem sinopse (inalteradas) | 551 |
| Idioma de baixa confiança, marcado na ficha | 22 |

Nesses 22 casos, quando não há sinal forte de português, o texto foi registrado como `en`. Assim a
geração ainda escreve uma pt-BR para ele (há textos em francês e finlandês entre eles).

Os 76 textos do snapshot de 08/09 foram registrados como `original_rewrite`, aprovados por
`catalog-pilot-review`. Eles foram escritos em pt-BR pelo prompt de pesquisa da trilha A
(`docs/catalog-pilot.md`).

**Verificações:**

- Todas as 2.649 fichas mantêm todos os campos anteriores idênticos (`synopses` é aditivo).
- Todo texto anterior está presente em `synopses`.
- Nenhum texto exibido e nenhum fingerprint de revisão mudou.
- Uma segunda execução não altera nada.

**Reversão:** restaurar `catalog.json` do checkpoint. A primeira execução classificou os 76 textos de
08/09 como extratos literais. Ela foi revertida pelo checkpoint e refeita; a reversão está registrada
na trilha.

## Geração do idioma que falta

```sh
# Simulação (padrão): lista o que seria gerado e a estimativa de custo
node scripts/catalog-mvp/synopsis-i18n.mjs generate --language both --limit 50

# Execução: grava somente rascunhos
node scripts/catalog-mvp/synopsis-i18n.mjs generate --provider claude --model sonnet \
  --limit 50 --budget-usd 2 --execute
```

**Direções.** Original em inglês gera uma reescrita pt-BR original. Original em português gera uma
reescrita em inglês. As instruções pedem 60 a 120 palavras e proíbem tradução frase a frase, cópia de
sequências, fatos fora da referência ou dos metadados e marketing. Com referência fraca, o modelo
escreve menos e marca `confidence=low`. O texto de referência é tratado como dado, não como
instrução.

**Provedor.** Reutiliza `llm-providers.mjs`, sem ferramentas: `claude` (Claude Code headless),
`anthropic-api` ou `codex`. O modelo padrão é Sonnet com effort `medium`.

**Seleção:**

- fichas `ready`, na ordem de prioridade do catálogo;
- `--ids-file` seleciona fichas específicas;
- um texto existente (rascunho, aprovado ou rejeitado) nunca é sobrescrito;
- `--include-rejected` regera rejeitados.

**Orçamento.** `--budget-usd` limita o gasto da execução (padrão US$ 1). Cada chamada recebe o saldo
restante como `--max-budget-usd`, e a execução para quando o saldo acaba.

**Retomada:**

- rascunhos são gravados a cada lote, então uma nova execução continua do ponto onde parou;
- falhas ficam em `synopses/state.json` e são puladas até `--retry-failed`;
- Ctrl+C encerra depois do lote em andamento.

**Controles de qualidade gravados em `llm.flags`:**

- `high_overlap`: sobreposição de trigramas com a fonte acima de 20%;
- `length_out_of_range`: fora de 40 a 140 palavras;
- `language_mismatch`;
- `low_confidence`.

Antes de gravar, o sistema confere se a referência ainda é a mesma (`basedOn.textSha256`).

**Artefatos.** Ficam em `synopses/runs/<runId>/batch-NNN-<idioma>/`: `prompt.txt`, `schema.json` e
`output.json` (saída e telemetria). O resumo da execução fica em `run.json`.

### Validação de 23/11/2026

| Item | Valor |
|---|---|
| Execução | `1795464694379-f831f65c` |
| Configuração | Claude Code, Sonnet 5.5, effort medium |
| Rascunhos | 10: 7 pt-BR e 3 em inglês |
| Lotes | 3, nenhuma falha |
| Duração | 20 s |
| Custo (preço de tabela informado pelo Claude Code) | US$ 0,057 no total, cerca de US$ 0,0057 por ficha |
| Sobreposição com a fonte | 0–13% |
| Alertas `low_confidence` | 2 (Disco Elysium e Tears of the Kingdom) |

As duas fichas com alerta têm referência de uma linha. O texto exibido no app não mudou em nenhuma
ficha. Na assinatura do Claude, o custo informado é nocional; o limite real é a cota do plano.

Em volume, o caminho é a API paga (`--provider anthropic-api`). A cerca de US$ 0,006 por ficha, as
cerca de 2.100 fichas com sinopse custam aproximadamente US$ 12 por idioma.

## Revisão

No Estúdio, a ficha mostra as duas colunas (Português (Brasil) e English). Cada coluna exibe:

- o status do texto e o selo "Exibida no app";
- a proveniência (fonte, licença, método e referência);
- o modelo e a execução, a confiança e a sobreposição;
- os alertas.

Textos gerados têm as ações **Aprovar**, **Rejeitar** (**Revogar**, se já aprovado) e **Editar**.
Editar salva o texto como rascunho, e a aprovação é um passo separado. O original coletado não é
revisado no Estúdio: continua com `build.mjs collect --reject-synopsis`, que agora também rejeita as
reescritas feitas a partir dele.

**Como a gravação é protegida:**

- O Estúdio grava por `POST /api/local-catalog/<id>/synopsis`.
- A rota só aceita requisições em localhost, com `LOCAL_CATALOG_MVP=true` e JSON da mesma origem;
  um formulário de outro site é recusado.
- A rota executa `synopsis-i18n.mjs review` como processo filho. Assim o Estúdio e a CLI têm um
  único caminho de gravação.
- A concorrência é otimista: a aprovação falha se o texto mudou depois que a página foi aberta.

**Na linha de comando:**

```sh
node scripts/catalog-mvp/synopsis-i18n.mjs review --id UUID --language pt-BR --action approve --note "ok"
node scripts/catalog-mvp/synopsis-i18n.mjs review --id UUID --language pt-BR --action edit --text "..."
node scripts/catalog-mvp/synopsis-i18n.mjs status   # cobertura por idioma, pendências e gasto acumulado
```

**Na visão geral e na lista:**

- A visão geral mostra, por idioma: original coletado, reescrita aprovada, rascunho, rejeitada e
  faltante, além da parcela de fichas em que o app exibe pt-BR.
- A lista tem os filtros "pt-BR aguardando revisão" e "Sem sinopse em inglês".

## Limites conhecidos

- **Referências curtas.** Muitas referências são frases de loja de uma linha (Nintendo, Steam). A
  reescrita fica correta, mas genérica. Usar o extrato da Wikipedia como fonte de fatos melhoraria
  o texto; o coletor guarda hoje uma única fonte por ficha.
- **Idioma não corrigível no Estúdio.** O idioma dos 22 originais de baixa confiança não pode ser
  corrigido pelo Estúdio.
- **Licença da reescrita.** A licença de uma reescrita não é declarada. Registramos a fonte dos
  fatos e a sobreposição medida. A política de direitos ainda precisa de decisão editorial.
