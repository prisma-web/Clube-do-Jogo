# Catálogo próprio — enriquecimento em lote de 24/11/2026

Esta rodada aumentou o número de fichas prontas, trocou capas horizontais por verticais, juntou
os lançamentos em par em pacotes de edições, recuperou trailers e mediu a mídia guardada. Quase
tudo foi programático; o único uso de modelo foi uma busca de trailers limitada a 120 jogos.
Os dados ficam em `.local/catalog-mvp/` (fora do Git); nada foi publicado em produção.

| Medida | Antes (23/11) | Depois (24/11) |
|---|---|---|
| Fichas admitidas | 2.649 | 2.649 |
| Fichas prontas (o que o app mostra) | 2.077 | 2.617 |
| Prontas com capa vertical | 1.543 | 2.207 |
| Prontas com pacote de edições | 0 | 18 |
| Prontas com capa quadrada (caixa original) | 330 | 275 |
| Prontas com capa horizontal | 204 | 135 |
| Prontas com ano | 105 | 2.606 |
| Prontas com trailer | 621 | 1.289 |
| Completas (capa vertical ou pacote, plataformas e ano) | 94 | 2.218 |
| Completas com trailer | 68 | 1.140 |
| Capas ativas em disco | 2.084 arquivos, 82,0 MB | 2.628 arquivos, 111,7 MB |
| Capas de edições | 0 | 36 arquivos, 2,2 MB |
| Screenshots | 4.562 arquivos, 285,0 MB | 4.705 arquivos, 292,9 MB |

`node scripts/catalog-mvp/enrich.mjs measure` repete a medição; as duas medições desta rodada estão
em `.local/catalog-mvp/enrich/measure-before.json` e `measure-after.json`.

<details open><summary>O que mudou nos dados</summary>

- **Mais fichas.** O coletor terminou as 543 identidades que estavam admitidas e nunca coletadas
  (`collected`). Rodou sem galeria (`CATALOG_SKIP_GALLERY=1`) para preencher primeiro os quatro
  campos mínimos; `refine` completa as galerias depois.
- **Ano.** `release_year` vinha só de um evento qualificado como lançamento completo, e 1.994 fichas
  ficavam sem ano tendo datas de publicação no registro. Agora, sem lançamento completo, vale a data
  de publicação (Wikidata P577) mais antiga que não seja pré-lançamento (acesso antecipado, alfa,
  beta, demo, anúncio). A proveniência registra a base usada.
- **Capas verticais.** `enrich.mjs covers` procura, para cada capa horizontal, quadrada ou ausente:
  cápsula de biblioteca da Steam indicada pelo manifesto da loja (com conferência do nome) e, na
  falta do manifesto, o caminho convencional `library_600x900_2x.jpg`; capa vertical da GOG pelo ID
  do Wikidata; capa frontal do TheGamesDB com mesmo título, plataforma e ano; imagem principal do
  artigo do mesmo QID em outras Wikipédias, só vertical. 269 capas foram publicadas: 210 em
  fichas que já existiam (128 do TheGamesDB, 60 de outras Wikipédias, 16 da Steam, 6 da GOG) e 59
  em fichas coletadas nesta rodada. Todas passaram por conferência visual em folhas de contato; 13
  candidatas foram recusadas (screenshot, capa de outra edição, foto) e ficaram em `rejectedCovers`.
  Capa quadrada de plataforma cuja caixa é quadrada (PlayStation, Game Boy, DS, 3DS) é a capa
  original e fica como está quando não há alternativa vertical.
- **Pacotes de edições.** O Wikidata classifica o item do par como "versões pareadas" e lista cada
  edição em P527. 18 fichas ("Pokémon Ruby and Sapphire", "Fire Emblem Fates", "Oracle of
  Seasons and Oracle of Ages"…) continuam uma ficha só e ganharam
  `editions: [{ title, cover }]`, com a capa frontal de cada edição vinda do TheGamesDB. Sem modelo.
- **Trailers.** 669 trailers novos (628 → 1.297 no catálogo inteiro): 143 de decisões do Refino LLM
  de outubro que estavam paradas, 13 de propostas antigas nunca publicadas, 79 da busca limitada
  por modelo, 396 automáticos (281 do TheGamesDB, 85 da GOG, 24 do LaunchBox, 6 de páginas oficiais
  e Wikidata) e 38 do coletor nas fichas novas. Todo ID passa por oEmbed (título e canal) e pela
  política de título. Dois trailers de expansão publicados por engano foram retirados e ficaram em
  `rejectedTrailers`.
- **Compressão.** Ver seção própria abaixo.

</details>

<details><summary>YouTube bloqueado nesta máquina</summary>

`/etc/hosts` tem um bloco `youtube-blocker` que aponta `youtube.com`, `www.youtube.com`,
`youtube-nocookie.com` e as APIs do YouTube para `0.0.0.0` e `::`. Por isso `ipv4first`/`family: 4`
não resolve: o IPv4 também está bloqueado. O bloqueio é deliberado e foi respeitado: nenhum script
resolve o YouTube por outro DNS nem por IP fixo.

A validação de trailers lê o mesmo documento oEmbed por `noembed.com` quando o YouTube não é
alcançável (`scripts/catalog-mvp/youtube.mjs`); em máquina sem bloqueio a consulta vai direto ao
YouTube. A proveniência grava `oembedVia: "noembed.com"`. Consequências:

- o player embutido (`youtube-nocookie.com`) não toca nos navegadores desta máquina, então a
  reprodução continua não testada (`playbackTested: false`);
- `WebFetch` do Claude Code também não abre o YouTube aqui; a busca por modelo usa só `WebSearch`.

</details>

<details><summary>Política de título dos trailers</summary>

`trailer-match.mjs` substituiu a comparação antiga, que recusava trailers certos ("Fatal Frame 2"
para "Fatal Frame II", "GTA Vice City Official Trailer", "Halo 3 - First Announcement Trailer").
O nome do jogo precisa aparecer inteiro e o que vem depois dele precisa ser palavra de apresentação
conhecida (trailer, launch, E3, plataforma, ano do jogo), nunca um subtítulo desconhecido.

- Algarismos romanos de mais de uma letra, números por extenso e "&" comparam como iguais; siglas
  com pontos colapsam ("S.T.A.L.K.E.R."); abreviações comuns expandem (GTA, AoE, CoD, NFS, MGS).
- Continuam recusados: sequência, remake, remaster, outra edição, DLC, atualização de temporada,
  longplay, review, vídeo de fã, paródia, intro e gameplay sem ser trailer.
- Comercial de TV conta como apresentação (jogos antigos não têm "trailer").
- Indicação revisada (pessoa ou modelo julgou aquele vídeo) aceita também trailer com nome próprio
  ("Elden Ring – Rise, Tarnished | Launch Trailer"), o nome curto numerado ("Uncharted 2") e vídeo
  do canal do próprio publisher sem a palavra trailer.

Preferência declarada: trailer ausente a trailer errado.

</details>

<details><summary>Capas no app: pacote de edições e arte horizontal</summary>

`GameCover` (`apps/web/src/components/game-cover.tsx`) mantém as props e os usos existentes.

- **Pacote.** De 2 a 5 edições lado a lado, cada capa cortada em diagonal e centrada na própria
  fatia, com filete claro entre elas (`game-cover-pack.tsx`).
- **Horizontal ou quadrada.** A arte aparece inteira sobre uma cópia ampliada, desfocada e
  escurecida, com vinheta. O logo nunca é cortado. Vale para proporção acima de ~5:6.
- **Sem prop nova nos usos.** A URL local da capa leva dicas na query: `editions=N` e
  `fit=contain` (`apps/web/src/lib/catalog-cover.ts`). As capas das edições saem da mesma rota,
  `/api/local-catalog/<id>/cover?edition=<posição|hash>`, e por isso as regras do proxy para capas
  já valem para elas. Quem ignora a query recebe a capa principal. A prop opcional `editions`
  existe para uso direto. Para arte remota sem dica, a proporção é medida ao carregar.

Conferência visual: `node scripts/catalog-mvp/verify-covers.mjs` (ambiente Harbor `mvp` ativo)
abre `/mvp/covers`, confere o layout de cada grupo e salva screenshots em
`.local/catalog-mvp/verification/` (`covers-*.png`, `studio-*.png`).

</details>

<details><summary>Estúdio (/mvp)</summary>

- Filtros novos em Jogos: orientação da capa (horizontal, sem capa vertical, quadrada, vertical),
  trailer, edições e compressão. A visão geral ganhou as barras correspondentes, com link.
- A miniatura da lista e a capa da ficha usam o `GameCover` do app.
- Ficha: orientação e tamanho guardado da capa, registro de compressão, capas e origem de cada
  edição, e do trailer: quem propôs, nota do validador, por onde o título foi conferido e fonte.
- **Capas no app** (`/mvp/covers`): capas reais em cada layout, no card 3:4 e nas miniaturas, mais
  uma montagem de teste de 3, 4 e 5 edições.

</details>

<details><summary>Compressão</summary>

Limites: capa e capa de edição dentro de 600×900 em WebP qualidade 80; screenshot com até 1280 de
largura. Toda gravação nova passa por um único codificador (`encodeCover` em `media.mjs`).

`optimize-media.mjs` mede os arquivos existentes e **só reduz o que está acima do limite**.
Arquivo dentro do limite mantém os bytes: recodificar um WebP com perda no mesmo tamanho gera uma
segunda geração de artefatos para ganhar poucos por cento. Screenshots têm o nome igual ao hash do
conteúdo e nunca são reescritos. As medições ficam em `provenance.coverFile` e
`provenance.galleryFiles`, fora do que o fingerprint de revisão cobre.

Resultado: 2.627 capas medidas, 38 acima de 600×900 reduzidas (0,66 MB a menos) e 2.589 mantidas; 36 capas
de edições e 4.705 screenshots dentro do limite, nenhum acima de 1280 px. Em disco, as capas ativas
passaram de 82,0 MB em 2.084 arquivos para 111,7 MB em 2.628 (39 KB → 42 KB por capa): há 544 capas
a mais, e uma capa vertical 600×900 pesa mais que a miniatura horizontal que ela substituiu. Os
screenshots foram de 285,0 MB para 292,9 MB por causa das 143 imagens que as decisões do Refino
LLM acrescentaram. O histórico de capas substituídas (`covers/*.before-*.webp`) soma 16,2 MB.

A tentativa anterior (interrompida) tinha recodificado todas as capas de q82 para q80 e 571
screenshots de q74 para q80: as capas perderam uma geração por 9% de bytes e os screenshots
cresceram 1,3 MB e deixaram de bater com o hash do nome. Os arquivos originais foram restaurados de
`.local/catalog-checkpoints/pre-portable-paths-20261123-160806.tar.gz` (conferidos contra os bytes
da proveniência e contra os hashes) antes desta rodada.

</details>

<details><summary>Modelos: o que rodou e como a camada está configurada</summary>

- **Rodou:** `trailer-llm.mjs`, provedor `claude`, modelo `claude-fable-5-2`, effort `medium`, só
  `WebSearch`: 12 chamadas de até 10 jogos, 120 jogos no total, 105 propostas, 79
  trailers publicados; 155 buscas web, 2,10 M tokens de entrada e 0,24 M de saída, 11 min 39 s e
  US$ 27,79 de custo nominal informado pelo Claude Code (assinatura, janela do Fable). O teto do script é de 150 jogos no total (livro-razão em
  `enrich/trailer-llm-ledger.json`) e cada jogo é perguntado uma vez. O modelo só propõe uma URL;
  a publicação depende de oEmbed e da política de título.
- **Não rodou:** Refino LLM visual, detecção de pacotes (resolvida pelo Wikidata), escolha de capa.
- **Provedores** (`llm-providers.mjs`, detalhes em `scripts/catalog-mvp/REVIEW.md`): `codex` é o
  padrão (`gpt-6-luna`, effort `high`); `auto` tenta o Codex e cai para o Claude só por falta de
  cota ou de binário (modelo do fallback `claude-fable-5-2`, ajustável com
  `CATALOG_FALLBACK_MODEL`); `anthropic-api` só quando escolhido pelo nome. O ambiente Harbor
  `catalog-review` está em `codex`: até a cota voltar (05/12) ele falha por cota em vez de gastar
  Claude sem aviso.

</details>

<details><summary>Comandos</summary>

```sh
node scripts/catalog-mvp/enrich.mjs measure                 # cobertura e bytes
node scripts/catalog-mvp/enrich.mjs years --execute         # ano a partir das datas guardadas
node scripts/catalog-mvp/enrich.mjs covers                  # descobre capas verticais (não publica)
node scripts/catalog-mvp/enrich.mjs editions                # capas de cada edição dos pares
node scripts/catalog-mvp/enrich.mjs trailers [--retry]      # descobre e valida trailers
node scripts/catalog-mvp/enrich.mjs reject-cover --id UUID --label "motivo"
node scripts/catalog-mvp/enrich.mjs apply [--execute]       # publica o que está em enrich/
node scripts/catalog-mvp/trailer-llm.mjs --limit 30 --provider auto --execute
node scripts/catalog-mvp/optimize-media.mjs [--execute]
node scripts/catalog-mvp/verify-covers.mjs
```

As descobertas gravam só em `enrich/` e `cache/enrich/` e podem rodar com o coletor ativo.
`years`, `apply` e `optimize-media --execute` escrevem `catalog.json`, usam o `worker.lock` do
coletor e fazem `catalog.json.bak-<data>` antes da primeira escrita do dia. `apply` é idempotente:
uma capa descoberta só substitui a capa para a qual foi procurada, um trailer só preenche vaga, e
URL rejeitada continua rejeitada.

</details>

<details><summary>Decisões tomadas sem consulta e o que falta</summary>

**Decisões**

1. **Ano pela data de publicação mais antiga** quando não há "lançamento completo". A regra
   anterior deixava 95% das fichas sem ano. Pré-lançamentos ficam fora; um lançamento completo
   posterior continua prevalecendo.
2. **Ano derivado não invalida revisão de mídia.** O fingerprint do Refino LLM inclui o ano, e
   preencher o ano tornou obsoletas 592 decisões pendentes. `provenance.releaseYearDerived` guarda
   o valor anterior e o fingerprint usa esse valor; as 689 decisões voltaram a ser aplicáveis.
3. **Bloqueio do YouTube respeitado**; oEmbed por `noembed.com`.
4. **Manifesto da Steam antes do caminho convencional** da cápsula, que pode trazer arte antiga de
   acesso antecipado. `MEDIA_VERSION` ficou em 3: as fontes novas rodam pelo `enrich.mjs`, sem
   invalidar 1.455 registros de refino nem o lote fechado de 649.
5. **Wikipédias de outros idiomas só com imagem vertical** e, se a imagem está no Commons, só com
   nome de arquivo de capa (imagem livre em artigo de jogo costuma ser foto ou screenshot).
6. **Capa quadrada é contada à parte**, não como falha. "Completa" significa capa vertical ou pacote
   de edições, mais plataformas e ano.
7. **Pacote exige ao menos duas edições com capa**; edição sem capa fica em `editionsMissing`
   (Yo-kai Watch 2: Psychic Specters). NieR ficou fora: só uma edição tem capa no arquivo. A capa
   principal da ficha continua existindo para quem não lê as edições (app mobile).
8. **Dicas na URL da capa** em vez de prop nova em cada uso, e capas de edição pela mesma rota da
   capa: `proxy.ts` e os componentes que usam `GameCover` não precisaram mudar.
9. **Não recodificar WebP que já cabe no limite**, e restaurar do checkpoint o que a tentativa
   anterior tinha recodificado.
10. **Modelo só para trailers**, 120 jogos de 150 permitidos, Fable com effort `medium`. Pacotes e
    capas saíram por fonte estruturada e conferência visual direta. O padrão do provedor `claude`
    continua `claude-opus-5-5`; o fallback do `auto` é o Fable.
11. **Indicação revisada tem política de título mais tolerante** que candidato automático, mas
    longplay, intro, sequência e outra edição continuam recusados.
12. **Coleta das fichas novas sem galeria** para priorizar os campos mínimos.

**O que falta**

- 410 fichas prontas sem capa vertical: 275 quadradas (em geral a caixa original) e 135 horizontais
  (mobile, navegador, jogos sem caixa). Filtro "Sem capa vertical" no Estúdio.
- 1.328 fichas prontas sem trailer. As fontes sem chave estão esgotadas; o próximo ganho vem de
  busca por modelo (30 jogos de saldo no teto atual; Codex a partir de 05/12) ou de índice de canais
  oficiais com chave da API do YouTube.
- Reprodução dos trailers não testada (YouTube bloqueado aqui). A amostra de títulos conferida
  manualmente indica poucos erros residuais, por exemplo trailer do remaster "HD" em ficha do
  original.
- Galeria das 540 fichas novas (`build.mjs refine`), sinopses pt-BR e categorias: não tocadas.
- 32 fichas fora do app: 22 sem imagem (2 delas também sem sinopse), 6 sem sinopse e 4 sem
  plataformas. Duas estão com nova tentativa agendada pelo coletor.
- As revisões LLM das fichas cuja capa ou trailer mudou ficaram obsoletas, como esperado, e voltam
  à fila do Refino LLM quando ele rodar.
- O modo fullstack (projeção no Postgres) e o app mobile não foram exercitados com as dicas de URL;
  ambos recebem a capa principal.
- `docs/design-system.md` tem uma alteração não commitada da tentativa anterior descrevendo o
  `GameCover` novo; o arquivo não pertence a este trabalho.

</details>
