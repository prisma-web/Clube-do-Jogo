# Experimento de mídia sem LLM — 08/09/2026

A decisão vigente substitui o alvo deste experimento: **a galeria foi adiada**. O produto procura
programaticamente uma única imagem por jogo, nesta ordem: capa oficial, arte oficial com nome/logo,
logo isolado e, se nada servir, placeholder tipográfico. Os resultados de galeria abaixo são apenas
histórico das abordagens rejeitadas e não são gates atuais.

O piloto substituto cover-only encontrou 9/10 candidatos no Commons: capa de Celeste e fallback de
logo/wordmark para oito jogos. Um adaptador secundário obteve a capa de Baldur's Gate 3 na Steam pelo
ID P1733 verificado no Wikidata, totalizando 10/10; os direitos desse candidato continuam
`unresolved`. A página local de inspeção é
`http://127.0.0.1:43124/cover-pilot.html`. Esse resultado mede descoberta, não publicação nem
autorização final.

A coleta programática é viável, mas o extrator genérico ainda não entrega dez fichas completas.
Celeste comprovou capa e galeria de boa qualidade com licença aberta; reprodução dos trailers dentro
do aplicativo ainda não foi validada. Nenhum registro publicado, decisão humana ou banco foi alterado.

Na época deste teste, o alvo experimental era capa + três imagens. Essa decisão foi revogada; os
números são mantidos somente para rastreabilidade.

<details><summary>Teste adicional Commons-first nos dez jogos</summary>

Executado sem LLM, sem download adicional de imagens e sem publicação pelo coletor
`packages/catalog-sources/src/commons.ts`; checkpoint em `.local/commons-pilot/results.json`.
Wikidata identifica arquivos/categorias Commons; o coletor consulta subcategorias de mídia, busca e
licença por arquivo. Seleção por sinais textuais é apenas candidata, não garantia da identidade/edição.

Resultado final após retomar os lotes limitados: Celeste teve capa + três screenshots candidatas;
Minecraft teve três candidatas de galeria, sem capa selecionada, incluindo screenshots de versões
antigas que ainda exigem escolha editorial. Hades, Half-Life 2, Baldur's Gate 3, Elden Ring,
Ocarina of Time, Persona 5 Royal, NieR: Automata e Balatro não tiveram conjunto selecionado suficiente.
As dez consultas terminaram sem erro no checkpoint final. Muitas possuem `truncated=true`: limites
de páginas/itens foram atingidos, portanto não afirmar que todas as imagens existentes foram examinadas.
Busca por nomes ambíguos também retorna ruído (Hades mitológico, por exemplo); não publicar isso como
arte do jogo. Cobertura limitada não é motivo para chamar LLM automaticamente.

Houve HTTP 429 durante a coleta. O coletor passou a espaçar chamadas em 5,1 s, parar o lote,
persistir checkpoint e aguardar cooldown antes de retomar sem repetir identidades concluídas.
Hardening posterior inclui `maxlag`, parada em `ratelimited`/`maxlag` e `Retry-After`; essas últimas
ramificações não foram exercitadas novamente contra a fonte real. Testes de classificação/licença,
identidade inválida, erro MediaWiki e parada em HTTP 429 passaram; suíte geral chegou a 30 testes.

Decisão do usuário: Commons primeiro; buscar outras opções somente quando faltar material, incluindo
fontes sem proibição explícita. Registrar essa ausência como situação de direitos não esclarecida,
não inventar autorização. Fontes oficiais em bulk são viáveis por estruturas compartilhadas e
adaptadores por fonte; não há promessa de scraper universal ou integração já entregue para todos.

Comparador posterior: `node scripts/catalog-media-comparison.mjs` gera em
`.local/media-comparison/` um índice/`portable.html` e páginas autocontidas para V1 genérica, V2
refinada, V3 Commons-first e V4 hipótese permissiva. A V4 assume, para a comparação solicitada,
que fontes sem proibição explícita podem ser usadas, mas exclui fallbacks das fontes de Hades,
Half-Life 2 e Minecraft por restrições já encontradas; a interface preserva que ausência de proibição
não foi verificada como autorização. Com os artefatos disponíveis: V3 completou capa + três imagens
em 1/10; V4 mostrou ao menos três imagens em 6/10. Isso mede disponibilidade no teste, não aprovação.

</details>

<details><summary>Relatório portátil, compressão e fontes adicionais</summary>

O usuário reportou imagens quebradas ao abrir o HTML. Os arquivos existem, mas o HTML referenciava
arquivos irmãos por caminhos relativos; isso é compatível com falha na visualização fora da pasta
original. `node scripts/catalog-media-portable.mjs` gera `portable.html` nas duas pastas do piloto,
com imagens embutidas, sem dependência desses caminhos. Não foi verificado no visualizador do usuário.
Originais são preservados; conversão WebP qualidade 82 e dimensão máxima 960 px só é usada se produzir
menos bytes. Não é configuração definitiva para mídia de produção nem resolve downloads que já foram
recusados por tamanho antes da conversão.

Medição: as 23 imagens da rodada refinada passaram de 5.380.267 para 1.184.208 bytes (78% menores),
com redução de resolução quando aplicável. O HTML completo ocupa 1.587.358 bytes devido também ao
base64. Na primeira rodada, 46 imagens passaram de 8.061.006 para 1.401.599 bytes (83% menores).
Inspeção da amostra Celeste comprimida mostrou texto legível, com suavização de pixel art; considerar
WebP lossless e preservar a resolução quando isso importar. Validação estrutural: nenhuma imagem
relativa restante nos dois arquivos portáteis; script passou na verificação de sintaxe.

Fontes investigadas: Steam oferece assets de loja padronizados enviados por desenvolvedores, mas
[a documentação de assets](https://partner.steamgames.com/doc/store/assets/standard) não concede
licença geral de redistribuição a terceiros. É candidato de descoberta, não autorização de ingestão.
[Games Press](https://www.gamespress.com/en-GB/Site/TermsAndConditions) prevê uso comercial sem criar
obras derivadas, mas ressalva direitos de terceiros, créditos, termos específicos e ausência de garantia
de publicabilidade. A página direta retornou 401 nesta investigação; texto consultado via índice de
busca. Confirmar termos atuais e acesso automatizado antes de integrar. SteamGridDB organiza artes
por grids/heroes/logos/icons; não foi possível verificar uma autorização comercial abrangente. Nenhuma
dessas fontes foi habilitada ou consultada em massa nesta rodada.

</details>

<details><summary>Resultados observados nos dez jogos</summary>

Primeira rodada: Wikidata P18/P1651, metadados de arquivos Commons e HTML de uma página oficial por
jogo; até seis candidatos de imagem por página e três consultas oEmbed por jogo. Encontrar um recurso
não equivale a aprovar identidade, papel editorial, edição, licença ou funcionamento no aplicativo.

| Jogo            | Imagens/capa                                                                                                                        | Vídeo                                                                                                    |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Hades           | Após adaptar seleção: capa 570×786 e três screenshots 1920×1080 baixados; outros dois excederam o limite de 1,5 MB por arquivo.     | Showcase e trailers de plataformas responderam via oEmbed.                                               |
| Celeste         | Capa original Commons 2600×4168, prévia local 330×529; seis screenshots distintos 1920×1080. Inspeção visual positiva.              | Launch Trailer `FqBj2IGg6Uw`, Maddy Thorson, identificado no site oficial.                               |
| Minecraft       | P18 é uma ilustração 407×381, não capa. Screenshot oficial baixado em 3840×2160; vários candidatos excederam o limite de bytes.     | Não encontrado pelo extrator utilizado.                                                                  |
| Half-Life 2     | Capa 400×550 e quatro screenshots distintos 1024×576, visualmente conferidos; arte horizontal adicional não conta como quinta cena. | Não encontrado nessa página.                                                                             |
| Baldur’s Gate 3 | Extração inicial pegou arte social, logos e prêmios: não é galeria aprovada.                                                        | Vídeos disponíveis, mas os três primeiros incluem animações/promocionais, não seleção válida de trailer. |
| Elden Ring      | Uma imagem Open Graph genérica salva em WebP; sem capa/galeria validada.                                                            | Gameplay Reveal, Story Trailer e Launch Trailer via Wikidata responderam via oEmbed.                     |
| Ocarina of Time | Requisição à URL oficial escolhida falhou. Não demonstra ausência de material em outras fontes.                                     | Não encontrado.                                                                                          |
| Persona 5 Royal | Predominaram assets de layout/personagens. Não demonstra capa/galeria adequada.                                                     | Não extraído do HTML inspecionado.                                                                       |
| NieR: Automata  | Seis candidatos 660×370 após adaptação; amostra visual mostrou gameplay com selo Xbox. Qualidade limitada para ampliar.             | Trailers de diferentes edições responderam via oEmbed; exige seleção da edição.                          |
| Balatro         | Arte e elementos do site, incluindo ícones 16×16: não equivale a capa + cinco screenshots.                                          | Launch Trailer `2n9pkiuSZLU` respondeu via oEmbed.                                                       |

Na primeira rodada, 14 consultas oEmbed tiveram sucesso, distribuídas por seis jogos. Não são 14
trailers aprovados. Os quatro jogos restantes não tiveram vídeos extraídos por esse método limitado.
Wikidata P18 trouxe imagem em apenas dois dos dez; não fornece sozinho a galeria desejada.
Uma screenshot de Hades inspecionada tem número de versão antigo visível: resolução boa não garante
que represente a versão final. Data/versão da captura também devem orientar a seleção editorial.

O embed de Celeste aberto diretamente retornou erro 153 (sem identificação do site de origem).
Dentro do site oficial, carregou título, autor, thumbnail e botão de reprodução. Não houve evidência
suficiente de reprodução efetiva para marcar o teste como aprovado. A documentação distingue
[erro 153 de bloqueio de incorporação 101/150](https://developers.google.com/youtube/iframe_api_reference).
Ainda testar no Studio/app, com Referer/origin corretos, interação real, avanço de tempo e fallback.

</details>

<details><summary>Licença: um caso positivo concreto e limites reais</summary>

A [capa de Celeste](https://commons.wikimedia.org/wiki/File:Celeste_box_art_full.png) tem CC BY-SA 4.0,
crédito Maddy Makes Games e confirmação de autorização do titular arquivada pelo VRT do Commons.
As seis screenshots 00–05 têm a mesma licença reportada individualmente pela API. Comparamos SHA-1
dos arquivos oficiais baixados com os originais Commons: **seis correspondências exatas**. A página da
[screenshot 00](https://commons.wikimedia.org/wiki/File:Celeste_screenshot_00.png) também registra a
autorização VRT. Isso permite fundamentar o uso nesses arquivos específicos, com crédito, link de
licença, indicação de alterações e condições de compartilhamento de adaptações; não licencia toda a
franquia nem obriga automaticamente a abrir o código do aplicativo.

Em contraste, a licença de fansites nos
[termos da Supergiant](https://www.supergiantgames.com/blog/terms-of-use/) é não comercial. Essa
permissão não basta para publicar a galeria de Hades no produto monetizado. Presskit, CDN acessível,
crédito ao autor e interesse promocional não substituem uma autorização aplicável.

Existem bloqueios técnicos de hotlink — por exemplo,
[Cloudflare Hotlink Protection](https://developers.cloudflare.com/waf/tools/scrape-shield/hotlink-protection/).
O teste não mediu prevalência desses bloqueios: não há porcentagem confiável a reportar.
Respostas HTTP bem-sucedidas não concedem direitos; hospedar no nosso storage elimina dependência
do hotlink, não resolve licença. Falha por limite local de bytes não é bloqueio imposto pelo site.

A [Lei 9.610/1998](https://www.planalto.gov.br/ccivil_03/leis/l9610.htm), especialmente arts. 29 e 46,
não oferece autorização geral para copiar uma galeria comercial por considerar improvável uma ação.
Exceções dependem do uso concreto; revisão jurídica é necessária antes de depender delas.
O caminho proposto é licença aberta verificada, política editorial/comercial aplicável ou autorização
do titular; casos pendentes permanecem fora da publicação. Canal de remoção ajuda a operar, mas não
é substituto de licença. Capturar o próprio gameplay também não elimina direitos sobre o jogo.

Não acessamos IGDB/RAWG. A mesma arte oficial pode existir nesses serviços: igualdade de pixels não
implica que eles sejam titulares exclusivos. Preservar origem/licença independente é o critério útil.

</details>

<details><summary>Reprodução, artefatos e próximos ajustes</summary>

```sh
node --test scripts/catalog-media-selection.test.mjs
node scripts/catalog-media-probe.mjs
node scripts/catalog-media-probe.mjs .local/media-probe-refined Q59756366,Q28451532,Q193581,Q21078985
node scripts/catalog-celeste-rights-probe.mjs
```

Resultados visuais locais: `.local/media-probe/index.html` (dez jogos) e
`.local/media-probe-refined/index.html` (quatro com adaptação de seleção). Cada pasta tem `results.json`
com URLs, HTTP, erros, candidatos e metadados; a segunda também tem `celeste-rights.json`.
São artefatos privados de inspeção, não a dashboard integrada. As duas pastas ocuparam aproximadamente
13,4 MB nesta execução; não baixamos vídeos, dumps, dependências ou arquivos de presskit.
O script verifica 1 GiB livre antes de iniciar e limita respostas durante a leitura: 8 MB para o lote
Wikidata, 2 MB para páginas/JSON e 1,5 MB por imagem; no máximo sete imagens por jogo com P18.

Três testes de regressão passaram: duplicatas de Celeste, seleção/deduplicação de Hades, e preservação
de papel desconhecido/direitos pendentes. A sintaxe do script foi validada. Este é um probe de coorte
fixo, não um crawler de produção: parser HTML limitado, sem navegação JS, sem retries/robots automático,
sem defesa de URL suficiente para aceitar entrada arbitrária, sem sincronização ou publicação.
Não expor como endpoint ou alimentar URLs de usuários sem hardening.

Próxima iteração recomendada: coletores por fonte com testes de fixtures, descoberta Commons por
categoria/identidade, dimensões e hashes persistidos, deduplicação perceptual entre fontes, seleção
de trailers por canal/edição/finalidade e teste de playback no app. Usar a licença verificada de
Celeste como primeiro caso completo. Não liberar as outras 90 identidades por enquanto.

O experimento não chama Codex CLI nem API de LLM. O worker anterior continua separado e ainda tem
seu caminho Luna/high; este teste não o converteu automaticamente em manutenção programática.

</details>
