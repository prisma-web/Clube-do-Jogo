# Fila inicial de 10 mil jogos

<details><summary>Cobertura histórica por plataforma</summary>

A seleção adicional está em `platform-selection.mjs`; a lista legível e contagens estão em
[`docs/catalog-platform-coverage.md`](../../docs/catalog-platform-coverage.md).
Não substitui o seed histórico de 10 mil: acrescenta identidades ausentes e prioriza a fronteira de aquisição.

- `node scripts/catalog-priority/platform-queue.mjs --summary`: simulação local, sem rede.
- `node scripts/catalog-priority/resolve-platform-identities.mjs`: resolve somente identidades pendentes;
  API serial, lotes40, intervalo3,5s, timeout25s, limite8MB/resposta. Interrompe429/503 e preserva checkpoint.
  Antes de retomar, respeitar `Retry-After` exibido. Não baixa mídia nem usa LLM.
- `node scripts/catalog-priority/platform-queue.mjs --execute --write-doc --summary`: admite identidades
  e ajusta prioridades em round-robin; exige worker.lock livre, cria backup e não inicia coletor.
  Execute **com os workers parados**. Ready e jobs concluídos permanecem intactos.
- `node --test scripts/catalog-priority/platform-queue.test.mjs`: identidade, preservação, ordenação,
  idempotência e rejeição de séries/franquias.

`platform-identities.json` preserva evidências de API e pendências (não é uma lista aprovada de mídia).
O relatório `.local/catalog-mvp/platform-coverage.json` registra o snapshot da última admissão.
Não confunda uma identidade `collected` com uma ficha preenchida: novas identidades entram vazias/queued.
Se reconstruir o índice histórico com `build.mjs`, reaplique a seleção curada com `platform-queue.mjs`
antes de retomar a coleta: o construtor original ainda produz somente seu corte de 10 mil.

</details>

`node --max-old-space-size=256 scripts/catalog-priority/build.mjs` coleta identidades leves e sinais
verificáveis para orientar aquisição, sem imagens, claims completos, agente ou API de LLM.
Execute da raiz do repositório. Requer o catálogo inicial em `CATALOG_LOCAL_DIR` ou `.local/catalog-mvp`.

<details><summary>Ordem e limitações</summary>

- Preserva os 100 IDs e títulos já testados; completa 200 âncoras de relevância histórica.
- Redirects Wikidata são canonicalizados somente quando comprovados pelo `entity.id` da resposta
  cacheada, preservando UUIDs testados. Jogos/remakes diferentes com mesmo título não são mesclados.
- Intercala histórico / atenção atual / histórico / recente ou anunciado, sem repetir QIDs.
- Histórico: quantidade de sitelinks Wikimedia no Wikidata; inclui projetos irmãos, não é
  exatamente quantidade de idiomas e não mede vendas, jogadores ou qualidade.
- Atenção atual: janela solicitada de sete dias de visualizações na Wikipedia inglesa, amostrados
  nos 1.500 candidatos mais fortes e candidatos recentes. `pageviewsDays` e `pageviewsWindow`
  registram a cobertura efetiva; ausência de medição permanece desconhecida, não zero.
- Recência: primeira data de publicação registrada no Wikidata, último ano/próximos dois anos,
  com pelo menos cinco sitelinks. Pode ser acesso antecipado; não é promessa de lançamento completo.
  Esta consulta usa o valor simplificado da data, sem precisão/qualificadores: `01/01` pode significar
  somente um ano conhecido. Use-o para triagem, nunca como data exata publicada na ficha do jogo.
- A seleção exige classificação direta como videogame e label inglês. A cobertura dos projetos
  Wikimedia favorece jogos mais documentados; títulos regionais e muito novos podem ficar ausentes.
- Os 10 mil são uma diretriz reproduzível, não “os 10 mil mais populares” como fato estabelecido.
  Relevância atual e próximos lançamentos ainda demandam revisão periódica desse índice.
- Paginação SPARQL sem ordenação global apresentou sobreposição entre páginas. IDs são deduplicados,
  mas o conjunto pode omitir candidatos da mesma faixa; não há garantia de censo ou corte global exato.

</details>

<details><summary>Resultado observado em 22/09/2026</summary>

10.000 QIDs e UUIDs únicos selecionados de 11.055 candidatos. Foram 73 requisições e 5,71 MB
recebidos; houve uma pausa de 120 segundos indicada por `429 Retry-After`, respeitada integralmente.
O processo serial teve RSS observado de aproximadamente 103 MB; essa observação não mede pico.

Atenção atual foi obtida para 1.438 jogos, com seis dias disponíveis (15–20/09) na janela solicitada.
Nos primeiros mil: 100 do lote testado, 100 âncoras adicionais, 498 entradas pela faixa histórica,
249 pela atenção atual e 53 pela faixa recente. Há jogos recentes também nas outras faixas.
Os 300 IDs do primeiro checkpoint inicialmente permaneceram entre os mil finais. A revisão posterior
identificou dois redirects: `Q16120630 → Q17452` (GTA V) e `Q24589167 → Q18345138` (God of War 2018).
Preservaram-se os UUIDs originais e foram retiradas apenas as identidades duplicadas do índice,
com reposição até 10 mil; `identityReview` registra evidências e IDs equivalentes.

O seed gzip tem aproximadamente 478 KiB. Essa coleta não mede o custo de enriquecer capas/sinopses
dos mil jogos nem comprova direitos de redistribuição de mídia; coletou somente identidades/sinais.

</details>

<details><summary>Execução, recursos e saídas</summary>

Consultas SPARQL divididas por faixa de sitelinks; paginação de 1.500 resultados, entidades leves em
lotes de 50, concorrência de rede 1 e intervalo mínimo de 1,4 segundo. Respeita `Retry-After` de
429/503; pausas acima de dois minutos interrompem a execução para retomada posterior. Uma consulta
tem limite de 65 segundos e resposta limitada a 8 MB. Não faz consultas SPARQL globais ordenadas.

Cache em `.local/catalog-priority/cache`: sete dias para identidades e um dia para pageviews.
Checkpoints atômicos preservam trabalho entre reinícios. Reexecutar reaproveita respostas válidas;
não execute duas instâncias simultaneamente. Durante coleta, `phase` identifica resultados parciais.

- `.local/catalog-mvp/priority-index.json`: índice de consumo local, incluindo sinais e metodologia.
- `.local/catalog-priority/records.json`: candidatos antes do corte final.
- `data/catalog/priority-index-20260922.json.gz`: seed versionado completo da coleta desta versão.
- `Outputs/catalogo-prioridades-10000-2026-09-22-<timestamp>.tsv`: lista legível com colunas de evidência.

`node --test scripts/catalog-priority/rank.test.mjs` testa determinismo, preservação de identidades,
intercalação, deduplicação e ausência de popularidade inventada.

`node scripts/catalog-priority/refresh-identities.mjs` revisa o índice usando redirects observados
nos caches já coletados, sem rede e sem alterar `catalog.json`. Atualiza o seed canônico e cria
outro TSV em Outputs, preservando a entrega anterior. A reconciliação dos registros coletados e
eventuais referências no banco do produto é uma operação separada, não uma exclusão implícita.

</details>
