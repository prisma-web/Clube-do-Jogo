# Catálogo próprio — integração e testes locais

O teste atual usa a **UI real, login e Postgres/Supabase locais**, em
`http://127.0.0.1:43122/entrar`, ambiente Harbor `clube-do-jogo/fullstack` junto de `clube-do-jogo/auth`.
Conta exclusivamente local: `catalogo@local.test` / `Catalogo-local-2026!`.
Há uma lista priorizada de **10.000 identidades**. A execução de 22/09 terminou os **1.000 selecionados**:
**986 fichas completas e 14 em revisão**, sem jobs aguardando coleta. Somente fichas com nome,
imagem, sinopse e plataformas entram na busca principal; consulte
`npm run catalog:mvp -- status` para a quantidade efetivamente preenchida. Galeria permanece adiada.
Produção não foi acessada nem migrada; pagamentos estão desligados e o tema original é forçado.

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
  continuam separados. A migration `20260922010000_game_title_identity.sql` remove somente a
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
