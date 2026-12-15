# Catálogo próprio — integração e testes locais

O teste atual usa a **UI real, login e Postgres/Supabase locais**, em
`http://127.0.0.1:43122/entrar`, ambiente Harbor `clube-do-jogo/fullstack` junto de `clube-do-jogo/auth`.
Conta exclusivamente local: `catalogo@local.test` / `Catalogo-local-2026!`.
Há uma lista priorizada de **10.000 identidades**. A execução de 22/09 terminou os **1.000 selecionados**:
**986 fichas completas e 14 em revisão**, sem jobs aguardando coleta. Somente fichas com nome,
imagem, sinopse e plataformas entram na busca principal; consulte
`npm run catalog:mvp -- status` para a quantidade efetivamente preenchida. Galeria permanece adiada.
Produção não foi acessada nem migrada; pagamentos estão desligados e o tema original é forçado.

> **Atualização de 24/11/2026.** O catálogo local tem agora **2.617 fichas prontas** de 2.649
> admitidas, 2.207 com capa vertical, 18 pacotes de edições, 2.606 com ano e 1.289 com trailer.
> Fontes, comandos, política de compressão, bloqueio do YouTube nesta máquina e decisões estão em
> [Enriquecimento em lote](catalog-enrichment.md). Os números dos blocos abaixo são históricos.
> A reconciliação com os jogos de produção (mesmo documento) levou o catálogo a 2.754 fichas
> prontas e 8 de legado.

<details><summary>Retomada em 23/11/2026: caminhos portáveis, Refino LLM com Claude, piloto de modelos e Estúdio local</summary>

**Segurança dos dados.** Antes de qualquer alteração foi gerado
`.local/catalog-checkpoints/pre-portable-paths-20261123-160806.tar.gz` (423 MB; `catalog-mvp/` sem `cache/`).
O cache, os checkpoints e os backups que só existiam no notebook foram copiados para esta máquina.

**Caminhos portáveis.** Estado, manifests e sidecars de revisão guardavam caminhos absolutos do
notebook. Agora todo caminho dentro da pasta de dados é gravado relativo a ela (`scripts/catalog-mvp/paths.mjs`);
a leitura aceita os absolutos antigos. Digests de decisão (`llmRefinementHistory[].decisionDigest`) e chaves
de `review/apply-state.json` passaram a ser calculados sobre a forma portável. `migrate-portable-paths.mjs`
(dry-run por padrão, `--execute`, idempotente, recusa rodar com lock de executor) converteu uma vez
323 arquivos e 2.961 caminhos, recalculou 97 digests e 49 chaves. Verificação antes/depois: fingerprints
de revisão inalterados; `review.mjs audit`, `apply-review-batch` (689 selecionáveis, 41 já aplicados,
6 tentados) e `review-batch` (716 pendentes) idênticos ao código anterior; segunda execução sem mudanças.
Ficam como foram gravados: saídas brutas do modelo (`raw-result.json`, `prompt.txt`), `batch.log`,
backups e mensagens de erro. `provenance.importedFrom`/`importedPilot` apontam para pastas externas
(`Outputs/`) e são apenas rótulos históricos.

**Refino LLM.** `review-llm.mjs`, `review-batch.mjs` e `platform-cohort.mjs` aceitam
`--provider codex|auto|claude|anthropic-api` (padrão `codex` desde 24/11; `auto` cai para o Claude só
sem cota) e `--model` (`fable`, `opus`, `sonnet`, `haiku` ou ID completo). Contrato, isolamento e telemetria em `scripts/catalog-mvp/REVIEW.md`. O provedor
`anthropic-api` está implementado e testado com `fetch` simulado; ainda não há chave nesta máquina.
Harbor `catalog-review` usa `codex`, `gpt-6-luna`, effort `high`, concorrência 1 e teto de
US$ 3 por lote (em 23/11 era `claude`/`claude-opus-5-5`). Os ambientes `catalog`/`local` (trilha Postgres) continuam presos ao Codex.

**Limitação desta máquina.** `/etc/hosts` bloqueia `youtube.com` de propósito (IPv4 e IPv6). Desde
24/11 a validação oEmbed do coletor e de `apply-review` lê o mesmo documento por `noembed.com` e as
689 decisões pendentes foram aplicadas; ver [Enriquecimento em lote](catalog-enrichment.md). O
`WebFetch` do Claude Code continua sem abrir o YouTube aqui.

**Piloto (23/11, 10 jogos já revisados pela Luna, sem aplicação).** Saída em
`.local/catalog-mvp/pilot/2026-11-23/` (`comparison.md`, `comparison.json`, um diretório por modelo).
Revisão cega (`--blind`, sem `previousReview`), effort `high`, um lote de 10 por modelo:

| Modelo | Válidas | Concorda com Luna | Trailers propostos / passam no validador | Tempo | Tokens entrada (cache) / saída | Custo de lista |
|---|---|---|---|---|---|---|
| Haiku 5.5 | 10/10 | 5 | 7 / 3 (2 vídeos inexistentes) | 326 s | 1,76 M (1,00 M) / 95 k | US$ 0,42 |
| Sonnet 5.5 | 10/10 | 6 | 7 / 4 | 339 s | 0,99 M (0,72 M) / 60 k | US$ 1,30 |
| Opus 5.5 | 10/10 | 5 | 7 / 4 | 215 s | 0,67 M (0,46 M) / 37 k | US$ 1,75 |
| Luna (04/10) | – | – | 4 / 3 | ~266 s | – | plano ChatGPT |

Os três modelos Claude acharam trailers para os 3 jogos que a Luna deixou `incomplete`. A maior parte
das divergências é `proposed` contra `incomplete`/`approved`, seguindo a regra de ganho parcial do
prompt. Dois falsos negativos do validador `trailerScore`: "Fatal Frame 2" contra "II" e o sufixo
"(Trailer 7)". O Haiku declarou inspeção visual de imagens remotas que não podia abrir. Opus e Sonnet
registraram essa limitação.

Reescrita pt-BR da sinopse (`pilot.mjs synopsis`, sem ferramentas): 10/10 em português, 45–72 palavras,
sobreposição de trigramas com a fonte de 0–19%, confiança baixa marcada quando a referência é fraca.
Custo: Sonnet US$ 0,046 e Haiku US$ 0,009 por 10 jogos. O passo também recupera o ano de lançamento a
partir do texto de referência.

```sh
node scripts/catalog-mvp/pilot.mjs review   --ids-file IDS.json --label opus --model opus --budget-usd 5 --execute
node scripts/catalog-mvp/pilot.mjs synopsis --ids-file IDS.json --label synopsis-sonnet --model sonnet --execute
node scripts/catalog-mvp/pilot.mjs compare  --check-urls
```

**Estúdio local.** `/mvp` (Harbor `mvp`, porta 43125) foi substituído por "Catálogo · Estúdio local":
visão geral do pipeline, lista filtrável e paginada, e ficha por jogo com lacunas, fontes, créditos,
contact sheet da evidência e decisões LLM (incluindo as do piloto, via `CATALOG_PILOT_DIR`) lado a lado
com os dados atuais. Só responde em localhost; a única escrita é a revisão de sinopses geradas
(aprovar, rejeitar, editar), com trilha em `synopses/audit.jsonl`. `npm run test:catalog-mvp:browser`
verifica o Estúdio com o ambiente `mvp` ativo.

**Sinopses bilíngues.** Desde 23/11/2026 cada ficha guarda a sinopse em pt-BR e em inglês lado a lado,
com proveniência e status por idioma; o app exibe a pt-BR só depois de aprovada e, até lá, o texto
original coletado. Modelo, regra de exibição, migração, geração e revisão: `docs/catalog-synopses.md`.

</details>

<details><summary>Benchmark posterior: mais 250 refinos, custo e resultado — 22/09</summary>

Executado a pedido do usuário para decidir se o refino é viável em escala. Foram os **250 próximos
elegíveis por prioridade**, entre 965 elegíveis no início; não uma amostra aleatória nem uma nova
coleta do zero. Os 12 da rodada anterior não foram repetidos. Wikidata/identidades já estavam em
cache; novas páginas de mídia foram consultadas conforme necessário. Um worker serial, heap 256 MB,
sem LLM, browser, API paga ou serviço adicional; produção não foi acessada.

| Medida | Resultado |
| --- | --- |
| Tempo de parede | 859,98 s — **14 min 20 s** |
| CPU efetiva do worker | 58,44 s (44,45 s usuário + 13,99 s sistema), média de **6,8% de um núcleo** |
| Pico de RAM do worker | 303.280 KiB — **310,6 MB / 296,2 MiB** |
| Monitor de medição | ~104 MB de pico observado em amostra separada; não incluído no pico do worker |
| Memória disponível mínima da máquina durante amostragem | 5,60 GB; nenhuma pausa por recursos |
| Requisições | **775**, incluindo redirects |
| Corpos de respostas recebidos | **59.963.383 bytes (~60 MB)**; não captura de tráfego TLS/comprimido no fio |
| Crescimento do diretório do catálogo | **59.593.614 bytes (~59,6 MB)**, incluindo cache, capas e histórico; exclui artefatos do próprio benchmark |
| Capas verticais obtidas | **124**, entre 176 jogos da seleção sem capa vertical; 113 Steam e 11 Wikipedia |
| Trailers | Cinco candidatos selecionados; **quatro mantidos** após checagem dos títulos/contexto |

O total de capas verticais passou de 378 para 502. Os trailers passaram de 112 para **116 após a
correção**. O quinto candidato era um trailer de skins de League of Legends: foi retirado, preservado
em `rejectedTrailers` e o filtro passou a rejeitar skins/cosméticos/passe de batalha, com regressão.
`refine --id UUID --reject-trailer "motivo"` permite essa correção sem atualizar metadados. A correção
usou cache e não adicionou requisições/bytes aos contadores. Trailers mantidos: Skyrim (versão Switch),
Subway Surfers, Fire Emblem: Three Houses e Pokémon Pokopia. **Não houve teste de reprodução nem
revisão visual individual de todas as 124 capas nesta rodada.**

O benchmark bruto registra cinco candidatos e 117 trailers antes da correção, intencionalmente não
reescrito. Evidências: `.local/catalog-mvp/benchmarks/2026-09-22T17-30-13.058Z/`, com `before.json`,
`progress.json`, `resource-usage.json` e `report.json`. Comparação final dos mil jogos, também após
a correção: IDs, nomes, aliases, sinopses, plataformas, gêneros, lançamentos, nota/duração e jobs de
coleta preservados. As alterações de mídia aumentaram revisões; arquivos anteriores continuam no
histórico. O ambiente fullstack/auth permaneceu saudável e o worker encerrou.

165 jogos tiveram alguma ocorrência de fonte, mesmo quando outra fonte trouxe melhoria: 121
ocorrências de identidade incompatível, 37 de rede/timeout/cooldown, 28 HTTP 403/404, oito DNS, sete
fontes recusadas pela política e um excesso de redirects. Isso não significa 165 fichas quebradas;
as mídias antigas foram preservadas diante de falhas. A prioridade baixa `nice=10` foi confirmada
durante a execução; o launcher foi ajustado para garantir herança da prioridade antes do fork nas
próximas medições. O início da medição ocorreu antes dessa correção de prioridade.

**Conclusão:** computacionalmente leve e viável em segundo plano. O ganho é forte para capas, mas
o refino atual resolveu só quatro das 223 lacunas de trailer do lote. A próxima melhoria de trailers
é de descoberta/classificação, não aumento de CPU ou LLM recorrente.

Extrapolação linear, não promessa: mil refinos semelhantes levariam **~57 min**, ~240 MB recebidos e
~238 MB adicionais em disco. Restaram 715 elegíveis não tentados nesta versão: **~41 min**, ~171 MB
recebidos e ~170 MB adicionais, se o perfil das fontes for semelhante. Preferir três lotes
250/250/215 para manter o mesmo perfil de memória/checkpoint medido; não executar todos novamente
depois de cada atualização. Fontes, caches e composição dos lotes podem mudar esses números.

Repetir a medição sobre o próximo lote elegível:

```sh
npm run catalog:refine-benchmark -- 250
```

O comando altera a mídia do catálogo local, guarda snapshot anterior, mede CPU/RAM/disco/rede,
gera relatório único, preserva o lock do worker e envia parada graciosa se a memória disponível
cair abaixo de 1,5 GB ou o disco livre abaixo de 1 GB. Um resultado parcial não é marcado completo.

</details>

<details><summary>Refino de mídia aplicado após a v0 estável — 22/09</summary>

O primeiro passe agora compartilha uma política de mídia com o comando seletivo `refine`.
Consulta o asset vertical atual da Steam (não uma URL antiga deduzida), compara títulos de página
além do slogan OG, extrai `data-video`, prioriza candidatos pelo contexto e evita rebaixar capas
verticais já aceitas. Wikipedia e páginas oficiais específicas são alternativas de inspeção local;
direitos de publicação comercial continuam independentes da qualidade visual.

Aplicamos o refino a **12 jogos existentes**: seis ganharam capas verticais (Arceus, TOTK, Metroid
Dread, God of War 2018, Hades II e Bloodborne); Arceus também ganhou trailer. Os demais foram
preservados. Foram **50 requisições / 6.982.217 bytes**, sem chamada de LLM no coletor. Esse lote não
refez os mil jogos. Odyssey e Astro's Playroom ainda não ganharam arte vertical.

Verificação contra o checkpoint da tag `v0-stable`: os mil IDs, nomes, sinopses, plataformas, gêneros,
lançamentos, notas/duração e jobs de coleta foram preservados; somente seis revisões de conteúdo
aumentaram. A operação guarda capas antigas em `covers/<UUID>.before-<timestamp>.webp` e sua
proveniência em `coverHistory`; publica o snapshot atomicamente e aumenta `revision`. A API e a
URL `?v=revision` permitem ver o resultado sem restart. Um rollback posterior deve republicar
conteúdo antigo **com revisão nova maior**, pois a projeção não aceita revisão regressiva.

```sh
# Um lote limitado de lacunas ainda não tentadas nesta versão do refino:
npm run catalog:mvp -- refine --limit 10

# Reavaliação explícita de um jogo conhecido (preserva mídia boa):
npm run catalog:mvp -- refine --id 6f6faf0b-63b3-5686-aa84-0ac21269a754 --limit 1
```

Limites: um jogo por vez, teto de 18 operações de mídia por jogo (redirects podem aumentar o número
real de requisições), três páginas oficiais, dois candidatos a box, três validações oEmbed,
deadline de 90 s compartilhado com a coleta. Cache de descoberta por 24 h; imagens originais não
são duplicadas nele. Sem nova varredura automática de lacunas já tentadas, salvo erro após 24 h ou
nova versão do refino; `--id` permite tentativa explícita. A seleção automática não chama fontes
quando capa vertical e trailer já existem. O worker pausa se restar menos de 1 GB de memória/disco.

Não foi implementado o índice de canais da API YouTube: ainda exige chave e homologação. O trailer
novo de Arceus é a apresentação de evoluções finais, não uma promessa de melhor overview. O refino
preserva trailers existentes; encontrar um ID/oEmbed não garante reprodução. A documentação
completa de evidências e ressalvas está em [Refino de mídia](catalog-media-refinement.md).

Testes determinísticos após integração: **50 passaram**. O script `scripts/verify-local-media.mjs`
faz a verificação dedicada da UI/API sem votar nem alterar backlog; não confundir com o E2E social
anterior, que manipula fixtures de dados pessoais.

O probe de navegador passou para Arceus, TOTK e Hades II: API serviu exatamente os bytes locais,
capas verticais revision 2 apareceram na busca, fichas receberam embeds dos IDs esperados, sem
erros de página nem mudanças em backlog/votos (fingerprint antes/depois). Relatório e seis imagens:
`.local/catalog-media-refinement/verification/2026-09-22T17-23-41.996Z/`. Um browser/página, já
fechado; nenhum serviço novo. Reprodução não foi homologada: streams de vídeo foram bloqueados
para limitar tráfego; o iframe aparecer corretamente não comprova playback.

</details>

<details><summary>Resultado e custo observado do lote de mil</summary>

- Foram preservados os 100 jogos anteriores e processados mais 900. O conjunto coincide com os
  primeiros mil do índice revisado, com 1.000 UUIDs/QIDs distintos. `ready` é completude mínima,
  não aprovação editorial de todas as fichas.
- Auditoria: 989 imagens WebP decodificáveis, 23.995.888 bytes (~24 MB), sem hashes idênticos;
  519 artes horizontais e 111 trailers candidatos. Três das imagens pertencem a fichas ainda sem
  plataformas. Não houve teste de reprodução de todos os vídeos nem aprovação de direitos.
- Contadores acumulados: 3.831 requisições e 323.269.525 bytes recebidos (~323 MB), incluindo a
  coleta local inicial, tentativas e correções. O índice teve separadamente 73 requisições/5,71 MB.
  Os custos históricos dos pilotos importados não estão nesses contadores.
- Os 900 novos tiveram execução registrada entre 14:17 e 15:27 UTC em 22/09, cerca de 70 minutos,
  incluindo pausas e correções durante o desenvolvimento. Isso sustenta a viabilidade de 500–1.000
  jogos/dia nesta amostra; não é SLA das fontes nem benchmark isolado. Zero chamadas automáticas
  de LLM ou serviços cloud pagos nesta coleta; desenvolvimento e revisão assistida são separados.
- O diretório local do catálogo, com caches, imagens e evidências, ocupou ~155 MiB. Isso não inclui
  dependências/build Next, imagens Docker ou volumes do Supabase. O coletor terminou e não permanece
  consumindo recursos; só o app e o Supabase local foram deixados ativos para o teste do usuário.
- Os 14 casos em revisão têm 11 lacunas de imagem, três de plataforma e duas de sinopse (há
  sobreposição). A lista com IDs/campos está em `.local/catalog-mvp/audit.json`; fontes e motivos
  ficam em `catalog.json`. Exemplos: Tamagotchi/Klondike exigem revisão da identidade ampla;
  Marvel 1943 não tinha plataformas informadas; outros tiveram imagem pequena/ausente ou fonte
  bloqueada. Harry Potter apontava para desambiguação e Pokémon Yellow para artigo conjunto com
  outro QID — ambos foram rejeitados, sem assumir equivalência.
- Fruit Ninja foi recuperado pelo fallback de logo legível. O favicon de Stella Sora foi rejeitado
  após inspeção visual por ser avatar sem título; o arquivo e motivo estão preservados. Dwarf
  Fortress tinha Steam ID depreciado no Wikidata, deliberadamente não usado como associação válida.

</details>

<details><summary>Integração real e estratégia dos 10 mil</summary>

- `CATALOG_SOURCE=local-file`, apenas em desenvolvimento, troca somente o adapter `CatalogClient`.
  Não ativa `LOCAL_CATALOG_MVP`: autenticação, validação de sessão, RLS, clubes e dados pessoais
  continuam reais. O launcher lê as chaves do Supabase local, valida `127.0.0.1:54381` e sobrescreve
  configurações externas em memória; não imprime nem modifica credenciais de produção.
- A API projeta fichas prontas no banco social via `project_catalog_game`, preservando UUIDs e
  revisões. Abertura direta de detalhes também projeta/atualiza; falha na fonte preserva ficha já
  persistida. Backlogs não são recriados ou escopados pelo clube.
- Busca pendente usa o índice permitido de 10 mil. Solicitar grava uma outbox idempotente; um lote
  ativo a consome, aumenta prioridade e respeita backoff. Não dispara LLM ou fontes pelo request web.
  Com coletor parado, a solicitação aguarda sua próxima execução; não há promessa de resposta imediata.
- O índice preserva os 100 UUIDs testados, completa 200 âncoras e intercala relevância histórica,
  atenção atual e recentes/anunciados. Sitelinks e visualizações da Wikipedia são aproximações,
  não vendas ou número de jogadores. Cobertura de jogos muito novos/regionais é incompleta.
  Método, evidências e seed: [fila de 10 mil](../scripts/catalog-priority/README.md).
- GTA V e God of War (2018) tinham QIDs redirecionados: foram canonicalizados mantendo os UUIDs
  originais, com evidência e arquivo de duplicata em `mergedGames`. Jogos homônimos/remakes
  continuam separados. A migration `20261125010000_game_title_identity.sql` remove somente a
  unicidade de título, mantendo linhas, UUIDs e FKs; aplicada apenas no banco local.
- Sinopses novas vêm da loja, página oficial correspondente ou extrato da Wikipedia. Proveniência
  e licença declarada são preservadas; a ficha local exibe créditos quando disponíveis. Imagens
  e vídeos continuam candidatos para inspeção privada, não mídia liberada comercialmente.
- Uma revisão amostral encontrou a descrição do portal da franquia em Tomb Raider (1996).
  Foi substituída pelo extrato do artigo específico, conservando texto/fonte/motivo rejeitados.
  Uma regra estreita evita esse padrão de portal; não substitui revisão editorial de todas as fichas.
- Redirecionamentos da Wikipedia só são aceitos com o mesmo QID de destino, consultado via
  [`pageprops`](https://www.mediawiki.org/wiki/API:Pageprops), para não confundir jogo com artigo
  da franquia/coletânea. Páginas oficiais aceitam sufixos editoriais controlados e até duas fontes
  declaradas são tentadas sequencialmente, dentro do mesmo orçamento de tempo por jogo.

</details>

<details><summary>Rodar, pausar e retomar com poucos recursos</summary>

```bash
# O seed é somente para uma instalação sem catálogo; nunca sobrescreve a existente.
npm run catalog:mvp -- seed
npm run catalog:priority-pool
npm run catalog:mvp -- reconcile
npm run catalog:mvp -- expand --limit 1000
npm run catalog:batch
npm run catalog:mvp -- status

# Auth local primeiro. Não use supabase db reset nem o projeto vinculado de produção.
harbor start clube-do-jogo/auth
npm run db:local
node infra/app-db/seed-catalog-preview.mjs
harbor start clube-do-jogo/fullstack

# Liberar recursos sem apagar dados:
harbor stop clube-do-jogo/fullstack
harbor stop clube-do-jogo/auth
```

O comando de índice reaproveita cache. O seed versionado gzip em `data/catalog/` permite conservar
a lista auditada sem nova coleta; reconstrução exige fontes disponíveis. `reconcile` exige evidência
local dos redirects; execute após os respectivos caches existirem, não como passo obrigatório de
um seed recém-criado. Antes de reconciliar uma base já projetada, confira se UUIDs duplicados têm
referências no banco social; esse comando não migra referências sociais.

O batch usa um único worker de heap 256 MB, lotes de dez, Sharp com uma thread e cache de entidades
por arquivo. Verifica pelo menos 1 GB disponível de memória/disco entre lotes; heap não é RSS total.
Requisições são sequenciais, intervalo mínimo de 1,4 s em Wikidata/Wikipedia e 1,1 s nos demais hosts,
com `Retry-After`, `maxlag`, limites de tamanho/tempo e checkpoints. Falhas de fonte recebem espera
limitada; após repetidas falhas, a execução para com dados preservados. Ctrl+C pede parada segura.
Um crash pode deixar `worker.lock`: confira o PID antes de remover somente esse lock.
Para rejeitar uma sinopse identificada como incorreta, pare o batch e execute
`npm run catalog:mvp -- collect --id UUID --limit 1 --reject-synopsis "motivo"`.
O texto anterior fica arquivado; sua fonte não é novamente selecionada para essa ficha.
Existem também `--reject-cover` e `--reject-trailer`, com o mesmo requisito de ID e motivo.

Um único Next/Webpack, heap 1.536 MB, roda na porta 43122. O Supabase local inicia apenas os serviços
necessários de banco/auth/API/realtime/mail local; sem Studio, Storage, Edge, analytics ou pooler.
Não mantenha também o MVP 43125 ou o ambiente alternativo `local/web` 43126 (adapter Postgres).
O Studio permanece na porta 43124. Não é necessário executar build de produção.
O cache inicial das imagens Docker ocupa alguns GB; capas WebP são pequenas, mas cache de claims
é maior e precisa ser monitorado. Nenhum recurso cloud pago foi criado.

`refresh --limit 10` atualiza somente metadados vencidos, preserva capa/sinopse/trailer e incrementa
revisão quando a projeção muda. Agenda sugerida: futuros 3 dias, recentes/sem data 7 dias, estáveis
180 dias. O refresh ainda é CLI, sem scheduler contínuo; não usa LLM. Consulta de fontes e gravação
da fila não dependem de usuário abrir uma ficha, exceto pela priorização de demanda.
Datas com somente ano/mês são tratadas como intervalos de incerteza: ano corrente recebe sete dias,
não é convertido artificialmente em janeiro para concluir que o lançamento é antigo.
`schedule`, com o batch parado, recalcula vencimentos a partir da última checagem de metadados,
sem rede e sem alterar conteúdo; útil após melhorar essa política.

</details>

<details><summary>Downgrades e evidência do teste fullstack</summary>

- Sem galeria, duração ou nota agregada. “Melhores notas” fica oculto neste modo, em vez de simular
  classificação. Trailer é opcional, e ausência usa a capa inteira. Arte horizontal mantém o título
  visível com `contain`, sem blur pesado. Não há tradução automática das sinopses.
- Ano ausente não é inventado a partir de datas sem contexto. O filtro “Anos futuros” continua baseado
  em ano conhecido e não cobre todos os jogos ainda não lançados no mesmo ano. As datas simples do
  índice servem para prioridade, não substituem datas qualificadas da ficha. Neste lote apenas 104
  fichas têm `release_year` publicado; outras preservam eventos de lançamento no snapshot, ainda
  sem mapeamento para o campo simplificado da UI.
- Metadados extras/lançamentos com contexto ficam no snapshot; nem tudo foi incorporado à UI real.
  Plataformas retrô/Switch 2 e aliases foram ampliados sem mudar IDs existentes; novas plataformas
  usam namespace interno, apesar do nome histórico `igdb_platform_id` na coluna de preferências.
- Catalog Studio/Postgres do construtor antigo ainda não lê este snapshot. Para este teste, operação
  é CLI; integrar dashboard, scheduler, object storage/backup e produção continua trabalho posterior.
- Índice de 10 mil não significa 10 mil fichas prontas, e 1.000 selecionados não significa 1.000
  aprovados. `ready` mede os campos mínimos, não revisão semântica, direitos ou reprodução de vídeo.
- O E2E local verificou login real, 24 capas iniciais, ficha direta de Pong, persistência do backlog
  em Postgres, criação de ciclo pela UI, voto num clube e ausência desse voto no outro, preservando
  a biblioteca pessoal. Verificou tema original e ausência de overflow em 375/320 px; não observou
  requests externos ou erros JavaScript no percurso testado. Não é auditoria completa do produto.
- `npm run test:catalog-mvp`: 42 testes determinísticos passaram; TypeScript passou com heap 512 MB.
  `npm run test:catalog-fullstack` reproduz o percurso e salva screenshots em
  `.local/catalog-mvp/verification/`. Use somente a conta fixture indicada: o teste cria um ciclo
  e registra Pong no backlog/voto local, sem apagar essas evidências.
  Nesta máquina o `/tmp` estava quase cheio; a última execução usou
  `TMPDIR="$PWD/.local/test-tmp" npm run test:catalog-mvp` (diretório criado antes), sem limpeza
  de arquivos de outros projetos nem desativação da proteção de espaço do coletor.
- O E2E também solicitou RuneScape e Spacewar! pela API real: o worker consumiu a outbox e ambos
  passaram ao mínimo completo. Um UUID fora do índice retornou 404, sem criar job. Uma transação
  local de regressão aceitou dois jogos homônimos distintos; rollback retirou apenas as fixtures.
  A rodada final confirmou projeção de Fruit Ninja, recém-coletado, pela API autenticada, com
  sinopse/plataformas e imagem acessíveis, sem reiniciar o aplicativo. O browser de teste foi fechado.
- `node --max-old-space-size=256 scripts/catalog-mvp/audit.mjs` verifica identidades, campos mínimos,
  arquivos WebP, bytes, fontes e hashes repetidos, sem rede. O resultado é `audit.json` junto do
  snapshot; imagem decodificável não comprova identidade visual ou direitos de publicação.
- A coleta inicial do índice usou 73 requisições/5,71 MB e respeitou uma pausa 429 de 120 s. Durante
  expansão dos jogos houve `maxlag`; a coleta esperou e retomou, enquanto o aplicativo seguiu
  servindo o snapshot. Medidas finais e ressalvas estão no resultado do lote acima.

</details>

## Anúncios e datas que andam

Cada ficha com item no Wikidata guarda três sinais, que a carga leva ao CGDB dentro do payload (`announced_at`,
`announced_source`, `awaiting_release`) e em `catalog_index.popularity`:

- **Anúncio** (`announcement {at, source}`): a data de P6949 ("data de anúncio") de melhor posto, a mais antiga
  (`wikidata-p6949`). Sem P6949, a data de criação do item no Wikidata (`wikidata-created`, primeira revisão em
  `cache/created/<QID>.json`), mas só se o item nasceu antes do início do primeiro período em que o jogo pode ter
  saído (lançamento ou acesso antecipado): criado antes de 15/10/2026 conta para um lançamento em 15/10/2026; criado em
  novembro não conta para um lançamento "nov/2026" nem para "2026". Um P6949 conta mesmo que o jogo já tenha saído
  (anúncio e lançamento no mesmo evento é notícia). A regra é calculada uma vez, no refresh/backfill
  (`announcementFor` em `scripts/catalog-mvp/policy.mjs`); as consultas só aplicam a janela de dias.
  Anúncio com precisão de ano não entra em Anúncios.
- **Aguardando lançamento** (`releasePending`): sem data de lançamento, sem acesso antecipado já aberto e, se houver
  P6949, anunciado há no máximo 3 anos (`ANNOUNCED_UNDATED_MAX_YEARS`); sem P6949, basta P577 "valor desconhecido".
  Anúncio mais antigo sem nenhuma data costuma ser jogo que saiu sem P577 no Wikidata (Iron Man VR) ou projeto parado;
  nenhum dos dois deve aparecer em Futuros, ao custo de deixar de fora os raros jogos ainda vivos (Beyond Good & Evil 2).
  Esses jogos entram em Futuros, depois de todos os datados.
- **Datas**: todas as datas de P577 não depreciadas contam; o posto "preferido" costuma marcar região ou edição, não o
  primeiro lançamento, e não substitui as demais. Adiamento só move a data quando a antiga é depreciada.
- **Popularidade**: número de sitelinks do item, limitado a 100 (`packages/domain/src/catalog-popularity.ts`).
  Desempata jogos do mesmo ano em Futuros e anúncios do mesmo dia.

O ano de lançamento segue o Wikidata enquanto o lançamento está em movimento (ano gravado ou novo ≥ ano corrente − 1);
salto de mais de 5 anos é recusado e anotado em `provenance.releaseMoveRejected`. Nenhum ano é apagado
automaticamente: quando o Wikidata deixa de dar uma data a um jogo que tinha ano, o ano fica e o caso vai para
`provenance.releaseMoveRejected` para revisão. Cada mudança de ano ou data entra em `provenance.releaseMoves` (últimas 10). A regra é
`nextReleaseYear` em `scripts/catalog-mvp/policy.mjs`, usada pelo refresh e pelo enrich.

### Descobrir anúncios

`npm run catalog:announcements -- <comando> --dir <.local/catalog-mvp>`; sem `--execute`, só simula.

| Comando | O que faz |
| --- | --- |
| `discover [--days 30]` | Busca no Wikidata jogos com P6949 na janela e itens de jogo criados na janela (P577 presente, nada antes da janela). Admite os inéditos com plataforma, notáveis (P6949, sitelink, obra derivada/série ou estúdio com ≥ 3 sitelinks) e ainda não lançados quando entraram no Wikidata. Grava linhas `lane: "announcement"` no `priority-index.json` (com cópia em `backups/<data>-anuncios/`), pedidos em `requests/` e o relatório em `announcements/discover-*.json`. |
| `created [--limit N]` | Busca a data de criação dos itens sem P6949 com lançamento recente ou sem lançamento. Só grava o cache. |
| `backfill` | Recalcula anúncio, aguardando e popularidade de todas as fichas a partir do cache, sem rede; incrementa a revisão quando a projeção muda. |
| `report [--today AAAA-MM-DD]` | Cobertura, anúncios nas janelas, mudanças de data e os 15 primeiros de Futuros e Anúncios. |

Cadência: toda semana e logo depois de cada grande apresentação (Game Awards, Summer Game Fest, Nintendo Direct,
State of Play, Xbox Showcase, Gamescom). Com o batch parado:

```sh
D=.local/catalog-mvp
npm run catalog:announcements -- discover --days 30 --dir $D            # confira admittedTitles e skipped
npm run catalog:announcements -- discover --days 30 --dir $D --execute
CATALOG_SKIP_GALLERY=1 CATALOG_LOCAL_DIR=$D node --max-old-space-size=512 scripts/catalog-mvp/build.mjs collect --limit 20   # até requests/ esvaziar
npm run catalog:announcements -- created --dir $D --execute
npm run catalog:announcements -- backfill --dir $D --execute
CATALOG_LOCAL_DIR=$D node --max-old-space-size=512 scripts/catalog-mvp/build.mjs refresh --upcoming --limit 400
node scripts/catalog-mvp/synopsis-i18n.mjs generate --dir $D --language pt-BR --ids-file <ids novos.json> --limit 50 --budget-usd 1 --execute
npm run catalog:announcements -- report --dir $D
```

`refresh --upcoming` cobre os jogos com lançamento não assentado e os anunciados no último ano. Depois, publique
como em `docs/deploy-runbook.md` (§5, "Anúncios e Futuros"). Sem arte vertical, a capa horizontal ou o logotipo
servem: a ficha fica pronta com qualquer imagem, e a interface mostra a proporção da URL (`ar`) com `contain`.

## Histórico: piloto leve anterior de 100 jogos

Os blocos abaixo registram o modo anterior 43125, que continua disponível, mas **não é o teste
fullstack atual**. Seus limites de localStorage e ausência de conta não se aplicam ao ambiente 43122.

<details><summary>Resultado histórico dos 100 jogos</summary>

Esta v0 integra a base própria às páginas do Clube do Jogo para teste no navegador, no tema padrão.
O mínimo escolhido é **nome, capa (ou arte representativa), sinopse e plataformas**; galeria fica
adiada e trailer é opcional. O pool contém as 100 identidades já cadastradas, preservando seus UUIDs.
Não é uma publicação comercial nem a homologação dos fluxos sociais completos.

Abra `http://127.0.0.1:43125/jogos` com o ambiente Harbor `clube-do-jogo/mvp` ativo.
Os totais efetivos de preenchimento aparecem na página e no comando `status`; 100 identidades não
significam automaticamente 100 fichas completas, aprovadas ou com direitos resolvidos.

Checkpoint de 22/09: **100/100 com os quatro campos mínimos**, 30 vídeos selecionados/candidatos,
2.933.796 bytes de imagens WebP ativas (cerca de 2,9 MB). Cinco imagens incorretas foram rejeitadas na
inspeção visual e substituídas; dois vídeos com edição incompatível ou escopo incerto foram retirados.
O resultado envolve reaproveitamento dos pilotos anteriores e essa revisão assistida, não uma
aprovação 100% automática. A coleta nova registrou 367 chamadas e 36,5 MB recebidos, incluindo
metadados, tentativas e correções; não inclui os custos históricos dos pilotos importados.

</details>

<details><summary>O que está integrado e o que foi reduzido nesta v0</summary>

As URLs reais `/jogos`, `/jogos/:id`, `/seus-jogos` e `/c/clube-do-jogo/jogo-do-mes` usam uma superfície
Next leve quando `NODE_ENV=development` e `LOCAL_CATALOG_MVP=true`. O catálogo é servido pela API local,
não pela IGDB nem por consultas ao Wikidata durante a navegação. A ficha mostra a imagem, sinopse,
plataformas, gêneros disponíveis, lançamentos com contexto e fontes. Arte horizontal é preservada
inteira sobre um fundo desfocado; sem trailer, a arte ocupa o espaço do vídeo. YouTube só carrega após
a ação de assistir.

| Capacidade | Limite local deliberado / recuperação posterior |
| --- | --- |
| Biblioteca pessoal | Adicionar/remover e marcar quero jogar, jogando ou concluído; `localStorage` deste navegador, sem conta, sincronização ou backup cloud. |
| Clube | Uma escolha local de jogo, separada da biblioteca pessoal; não é um ciclo compartilhado entre membros. |
| Conta e comunidade | Sem login, membros, convites, múltiplos clubes, votação ou chat neste ambiente. Reintegrar aos fluxos Supabase normais após avaliar o catálogo. |
| Monetização | Sem premium, pagamentos ou anúncios nesta experiência. |
| Dados do jogo | Sem galeria, notas agregadas ou duração; trailer pode faltar, sinopse pode estar em outro idioma e capa pode ser arte horizontal. Recuperar campos somente com fonte e qualidade adequadas. |
| Cobertura | Busca restrita aos 100 UUIDs permitidos, sem catálogo amplo da IGDB ou criação de identidades por pesquisa pública. |
| Curadoria | Sem nova revisão por LLM ou aprovação editorial automática. Detecção de presença dos campos não valida identidade, conteúdo ou direitos da mídia. |
| Operação do catálogo | CLI e resumo de coleta na UI; o Catalog Studio existente, baseado em Postgres, ainda não lê este snapshot JSON. Conectar ou importar pelo contrato do catálogo antes de abandonar este modo de teste. |
| Aparência | Tema original, sem fundos animados, restauração de temas pesados ou registro PWA nesta superfície. |

Essas reduções são próprias do modo local: **as funcionalidades existentes não foram apagadas**.
O guard local bloqueia métodos de mutação e as demais APIs; não migra nem escreve na produção.
Promover o catálogo aos fluxos sociais reais ainda exige reconciliar identidades, validar projeção,
permissões e eventuais migrações incrementais. A escolha local do clube não comprova essa integração.

Direção visual: pôster, título e sinopse precedem ações sociais, inspirados na
[ficha do Letterboxd inspecionada no Mobbin](https://mobbin.com/screens/64fa6acf-3fc9-4593-a011-1fd3d5f33996).
[Backloggd](https://backloggd.com/games/hollow-knight/) também orientou a referência de produto; sua
página textual foi consultada, mas a inspeção visual no navegador foi bloqueada. Nenhuma dessas
referências comprova a usabilidade do MVP; esta precisa ser avaliada no teste local.

</details>

<details><summary>Origem dos dados e política de coleta</summary>

- O seed importa identidades e textos básicos de `data/catalog/pilot-20260908.jsonl.gz`.
  Parte desses textos foi pesquisada/revisada anteriormente com IA. **O novo worker não faz chamadas
  de LLM**, não invoca Codex e não consome uma API de modelos; isso não torna o histórico dos textos
  inteiramente programático.
- Resultados dos pilotos de mídia anteriores podem ser importados explicitamente, com proveniência
  e registros de revisão preservados. Uma importação não concede licença de uso.
- Wikidata fornece identidades e metadados. O worker ignora claims depreciados e exige Steam App ID
  único e correspondência de nome/edição para usar a loja. Prefere o header atual da Steam, evitando
  URLs adivinhadas de biblioteca que podem continuar entregando arte antiga de acesso antecipado.
- Sem imagem existente, tenta arte da página oficial (`og:image`); um ID Nintendo único tem
  preferência sobre microsites promocionais antigos. O título da página precisa corresponder ao
  jogo; logos de editora e páginas de sequências são rejeitados conservadoramente. Isso reduz erros,
  mas as artes continuam candidatas, não capas editorialmente aprovadas.
- Como último recurso desta inspeção privada, usa a imagem principal da página correspondente na
  Wikipédia. Ela pode ser não livre: **Wikidata CC0 não licencia automaticamente imagens de outras
  fontes**, e a publicação comercial continua pendente de análise/autorização apropriada.
- Sinopses existentes são preservadas. Na ausência, pode usar descrição curta da Steam ou resumo
  da página oficial, atribuído e sem reescrita. Não há promessa de tradução ou originalidade desse texto.
- Trailers vêm de links já conhecidos no Wikidata/página oficial, com filtro de título e consulta
  oEmbed. Isso não comprova reprodução, edição correta ou aprovação editorial. Não usa a API de busca
  do YouTube nem busca automática por LLM.
  `collect --id UUID --reject-trailer "motivo"` preserva o registro rejeitado e impede selecionar
  novamente aquela URL; a ficha pode ficar somente com a imagem.

Dados ficam em `.local/catalog-mvp/catalog.json`, cache JSON e `covers/*.webp`. Atualizações do snapshot
são atômicas; a API lê a cópia local. Não há Postgres, Docker, Supabase ou storage cloud necessários
para este teste. Preservar a pasta inteira permite transportar o snapshot e suas capas; o formato
local não substitui a estratégia futura de Postgres portável e object storage.

</details>

<details><summary>Os cinco controles operacionais e as atualizações</summary>

1. **Fila retomável:** jobs persistidos por UUID, prioridade, tentativas e próximo horário;
   checkpoint por jogo e lock de processo único. Coleta interrompida pode ser retomada sem reiniciar
   tudo. Identidades externas ao pool não entram por pesquisa do usuário.
2. **Limites por fonte:** chamadas sequenciais, intervalo de 6,1 s para Wikidata/Wikipedia e 1,1 s
   para outros hosts; cooldown persistido em HTTP 429/503 respeita `Retry-After`. `maxlag` do Wikidata
   também adia consultas, com tentativas limitadas. Falhas transitórias em fichas incompletas entram
   em retry com backoff; esgotamento ou falha definitiva exige inspeção/retentativa explícita.
3. **Orçamento:** enriquecimento limitado a 90 s por jogo, requisição a até 15 s, resposta de página
   a 4 MB e de imagem a 8 MB. A coleta inicial de entidades/rótulos em lotes antecede esse orçamento
   individual. Sharp usa uma thread, sem cache, teto de 24 MP e WebP de até 720 × 900; reserva mínima
   de disco de 512 MB antes da coleta. O heap de 256 MB é definido no comando abaixo, não um teto de
   RAM total do processo nem proteção para todo o disco em execuções futuras muito maiores.
4. **Atualizar sem regenerar:** `refresh` consulta metadados, preservando capa, trailer e sinopse.
   Ano é atualizado quando há evento explicitamente identificado como lançamento completo; sem essa
   evidência, mantém o ano inicial com sua proveniência, sem confundir port ou acesso antecipado.
5. **Estados separados:** `ready` significa mínimo preenchido; `review`, ficha incompleta com algum
   conteúdo; `collected`, ainda sem esse mínimo útil. Não são aprovação editorial, licença comercial
   nem garantia de funcionamento de trailer. Estado da fila e completude da ficha são conceitos distintos.

Política inicial e reversível de metadados: a cada **3 dias para futuros**, **7 para recentes ou sem
data conhecida**, **180 para estáveis**. A classificação usa as datas e qualificadores disponíveis;
fontes incompletas podem exigir revisão manual. `refresh --id UUID` força nova consulta de uma ficha.
**Não existe scheduler contínuo configurado nesta v0**: executar `refresh` é necessário para processar
os vencimentos. Saúde de trailers, substituição de capas e atualização de sinopses pré-lançamento
continuam tarefas futuras explícitas, não trabalho periódico de LLM.

A documentação atual do [Wikimedia](https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits) descreve
limites **por minuto**, não 100 jogos/dia: 10 requisições não identificadas, 200 com User-Agent conforme
e 2.000 para usuários estabelecidos autenticados. São limites condicionais e sujeitos a mudanças;
não se deve presumir acesso à faixa autenticada. O worker usa um ritmo conservador, lotes de entidades
e cache, sem SPARQL. Configure `CATALOG_USER_AGENT` com identificação e contato reais.

A referência anterior a 100 buscas/dia era sobre orçamento de busca do YouTube, não Wikidata; este
coletor não usa essa busca. Volume de 500–1.000 jogos/dia é uma hipótese operacional plausível para
coleta sequencial, **não um benchmark demonstrado**. Medir cobertura, tempo, falhas e limites antes
de ampliar; receber bloqueio não autoriza contorná-lo com múltiplas identidades.

</details>

<details><summary>Executar com poucos recursos e retomar</summary>

Na raiz `Code/`, execute somente o que for necessário:

```bash
# Somente a primeira vez: não sobrescreve um catálogo existente.
node --max-old-space-size=256 scripts/catalog-mvp/build.mjs seed

# Coleta pendências elegíveis; lotes menores ajudam a inspecionar consumo.
node --max-old-space-size=256 scripts/catalog-mvp/build.mjs collect --limit 10
node --max-old-space-size=256 scripts/catalog-mvp/build.mjs status

# Atualiza metadados vencidos; --id UUID força uma identidade existente.
node --max-old-space-size=256 scripts/catalog-mvp/build.mjs refresh --limit 10

harbor start clube-do-jogo/mvp
harbor stop clube-do-jogo/mvp
```

`collect --id UUID` permite tentar novamente um jogo conhecido. `--import-pilot /caminho/absoluto`
importa explicitamente um piloto compatível; não use indiscriminadamente sobre uma seleção já
revisada, pois a importação pode substituir sua mídia. `CATALOG_LOCAL_DIR` troca a pasta do snapshot.
Para rejeitar explicitamente uma arte incorreta, use `collect --id UUID --reject-cover "motivo"`:
a imagem anterior e sua proveniência são preservadas, e a URL rejeitada não volta a ser selecionada
pela coleta automática. Não use esta opção para atualizações normais de metadados.

O ambiente Harbor inicia apenas o Next em loopback, porta 43125, com heap de 1.536 MB e saída de
desenvolvimento separada. Não inicia Studio, banco, worker de LLM ou stack social completa. Heap não
equivale ao RSS total; compile somente as rotas necessárias e monitore o consumo da máquina.

Ctrl+C solicita parada e preserva checkpoints. Se houver crash e sobrar `worker.lock`, confira o PID
e remova o lock somente após confirmar que o processo terminou. Não apague o catálogo para retomar.
Dados pessoais do teste ficam em chaves próprias do navegador; limpar o armazenamento do site os
remove, independentemente do snapshot dos jogos.

</details>

<details><summary>Verificações e limites da evidência</summary>

- `npm run test:catalog-mvp`: políticas, identidade, preservação de mídia durante atualização de
  metadados, seed não destrutivo, allowlist e interpretação de datas.
- TypeScript do aplicativo verificado com heap limitado a 512 MB.
- `npm run test:catalog-mvp:browser`: Chrome temporário, catálogo, busca, persistência do backlog,
  independência da escolha do clube, tema original, 320/375/900/1440 px, Axe WCAG A/AA e bloqueio de
  hosts externos/mutações/APIs alheias. Sem chamadas externas na navegação observada.
- Todas as 100 imagens ativas foram decodificadas localmente. Isso não substitui revisão editorial
  completa, liberação de direitos ou verificação da reprodução dos vídeos.
- O teste vivo `verify-refresh.mjs` encontrou `maxlag` no Wikidata e esgotou três tentativas: a
  atualização forçada não foi concluída. A navegação permaneceu funcional; os dados existentes não
  foram substituídos. A transformação que preserva mídia/sinopse é coberta por teste determinístico;
  repetir a integração viva após o cooldown continua pendente, sem ignorar o limite da fonte.
- Não foi feito benchmark de 500/1.000 jogos, build completo ou homologação social/comercial.

Screenshots de verificação ficam em `.local/catalog-mvp/verification/`. Apenas o Next do ambiente
MVP precisa continuar ativo para o navegador; não é necessário manter a coleta em execução.

</details>
