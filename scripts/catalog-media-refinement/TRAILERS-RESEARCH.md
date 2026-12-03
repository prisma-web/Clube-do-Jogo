# Trailers — ensaio isolado, 22/09/2026

O teste encontrou trailers oficiais programaticamente, inclusive Arceus em inglês. O gargalo é preservar a identidade da edição e consultar a página certa, não extrair um link. Nenhum candidato foi publicado, nenhum vídeo foi reproduzido ou baixado, nenhum LLM/CLI de geração ou chave foi usado no probe.

<details><summary>Evidências e resultados dos seis jogos</summary>

Código: `trailers-probe.mjs`; três testes unitários em `trailers-probe.test.mjs`, incluindo regressão para `data-video`. Resultados isolados, relativos à raiz do checkout:

- `.local/catalog-media-refinement/trailers/run-2026-09-22T16-25-13.835Z.json`: seis jogos, 30 requisições incluindo redirects e oEmbed, 1.185.463 bytes, 33,6 segundos.
- `.local/catalog-media-refinement/trailers/run-2026-09-22T16-27-30.234Z.json`: Arceus via provenance + notícia descoberta assistidamente, três requisições, 252.984 bytes.
- `.local/catalog-media-refinement/trailers/run-2026-09-22T16-28-14.121Z.json`: Arceus somente via provenance existente, duas requisições, 28.845 bytes. Esta rodada demonstra que a notícia/busca não era necessária; o primeiro relatório deduplicava por ID e retinha a última origem. Evidências por página permanecem completas; o código agora preserva todas as origens.

| Jogo                        | Evidência obtida                                                                                                                                                                                                                                                                                               | Limite                                                                                                     |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Pokémon Legends: Arceus     | `eyxGvVBlSDQ` extraído de `data-video` na [página original preservada na provenance](https://legends.arceus.pokemon.com/en-us/); oEmbed identifica trailer de evoluções finais e canal oficial Pokémon. `CfW0-DD6A10` também encontrado na [página japonesa](https://www.pokemon.co.jp/ex/legends_arceus/ja/). | A antiga P856 `legends.pokemon.com` hoje leva a Legends Z-A; jamais aceitar esse novo produto como Arceus. |
| Zelda: Tears of the Kingdom | P1651 já contém `2SNF4M_v7wc`; oEmbed confirma Official Trailer #1, Nintendo of America.                                                                                                                                                                                                                       | Não faltava ID no v0; reprodução não testada.                                                              |
| Zelda: Breath of the Wild   | Três IDs no [HTML japonês oficial](https://www.nintendo.com/jp/zelda/botw/index.html). `GjPidZXIuzs` e `c6zihcUDj6Y` confirmados como trailers pelo oEmbed.                                                                                                                                                    | A URL americana falhou nesta máquina; os candidatos confirmados estão em japonês.                          |
| God of War (2018)           | Página antiga redireciona a [portal da franquia](https://www.playstation.com/pt-br/god-of-war/), com 29 candidatos.                                                                                                                                                                                            | Os dois primeiros são bastidores, não trailers. Fonte oficial e título parcialmente igual não bastam.      |
| Hades II                    | Quatro IDs na [página oficial](https://www.supergiantgames.com/games/hades-ii/), incluindo o launch trailer já usado no v0. Dois P1651 validados por oEmbed.                                                                                                                                                   | Ordem do HTML/P1651 não implica melhor trailer; preferir lançamento/overview e edição correta.             |
| Spider-Man: Miles Morales   | P1651 fornece `_UO5SOL7ym0`, confirmado como trailer recap do canal PlayStation.                                                                                                                                                                                                                               | Página Insomniac retornou 404; outro ID retornou 403 no oEmbed.                                            |

A [notícia Nintendo](https://www.nintendo.com/us/whatsnew/a-new-trailer-for-pokemon-legends-arceus-is-here/) também contém o trailer inglês de Arceus: URL encontrada por pesquisa assistida, extração automática. Não confundir com descoberta integralmente programática desde uma entidade nova. A provenance original usada no teste pode ter sido obtida assistidamente em fases anteriores; sua reutilização aqui foi programática.

Limites: concorrência 1, intervalo mínimo 1,1 s, resposta até 4 MB, timeout 15 s, heap Node 192 MB (limite de heap, não medida de RSS), nenhuma execução de JS remoto. Nenhuma alteração em `.local/catalog-mvp` ou no aplicativo. Após a primeira rodada, o filtro de scripts foi estreitado para arquivos `.js` e exclui telemetria/challenges; não houve tentativa de resolver challenge ou burlar bloqueio.

</details>

<details><summary>Estratégia recomendada e custo</summary>

1. Reusar fontes específicas já aceitas na provenance, depois P1651 e P856 alternativas. Não sobrescrever uma origem histórica válida só porque a P856 atual foi reciclada.
2. Extrair URLs e atributos `data-video`/`data-youtube-id`; guardar todas as origens. Acrescentar aliases oficiais no idioma da página para Nintendo/Pokémon, com correspondência da edição. Coletar candidatos não significa aprová-los.
3. Se faltarem candidatos, usar uma lista curada de canais oficiais: `channels.list` recupera a playlist de uploads, e `playlistItems.list` lista até 50 itens por chamada por uma unidade. Indexar apenas o escopo necessário e procurar títulos localmente. Isso evita uma busca remota por jogo; não foi executado sem chave. [Fluxo oficial](https://developers.google.com/youtube/v3/guides/implementation/videos), [playlistItems.list](https://developers.google.com/youtube/v3/docs/playlistItems/list).
4. Reservar `search.list` para lacunas. A documentação atual separa **100 buscas/dia** das **10.000 unidades/dia dos demais endpoints**. Exemplo de planejamento: consultar 5.000 uploads de um canal custa 100 páginas/unidades, além de obter o canal e validar vídeos; não é preciso gastar 5.000 buscas. Aumentos de cota dependem de auditoria, não de contornar limites com projetos/chaves extras. [Cotas](https://developers.google.com/youtube/v3/getting-started), [auditoria](https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits).
5. Validar títulos, canal, edição, duração e restrições antes da seleção. `videos.list` custa uma unidade e aceita IDs agrupados; campos `status.embeddable` e `contentDetails.regionRestriction` permitem rejeitar casos conhecidos, mas nem `embeddable=true` garante reprodução diante de outras restrições. [Consulta](https://developers.google.com/youtube/v3/docs/videos/list), [campos/restrições](https://developers.google.com/youtube/v3/docs/videos).

O caminho de páginas públicas é leve neste ensaio, mas seis jogos não comprovam escala ou disponibilidade universal. Uma conta de API pública dedicada e restrita seria necessária para testar o índice de canais; não reutilizar chaves encontradas na máquina. Operação não precisa de LLM permanente. LLM/humano ficam para exceções de identidade, não para todo jogo.

Importante: manter o trailer escolhido não obriga a trocar o conteúdo, mas **metadados obtidos pela API YouTube precisam ser atualizados ou removidos em até 30 dias**, conforme condições aplicáveis ao armazenamento de dados não autorizados. Manter separadas a decisão editorial/provenance e o cache de metadados do provedor. Não propor um arquivo eterno de títulos/canais/statísticas obtidos da API. [Políticas, III.E.4](https://developers.google.com/youtube/terms/developer-policies).

</details>

<details><summary>TOTK na UI: o que foi e não foi diagnosticado</summary>

Leitura estática: `file-catalog.ts` aceita o URL existente; `youtubeEmbedUrl` produz o embed; `FloatingTrailer` e `next.config.ts` já usam `strict-origin-when-cross-origin`; a CSP permite `youtube.com` e `youtube-nocookie.com`. Essa política coincide com a [recomendação oficial](https://developers.google.com/youtube/terms/required-minimum-functionality#embedded-player-api-client-identity).

O [erro 153](https://developers.google.com/youtube/iframe_api_reference#onError) significa ausência de Referer ou identificação equivalente. Não foi reproduzido neste teste; não há evidência para atribuí-lo à política atual. Sem navegador também não foram verificados dados da projeção carregados pela UI, extensões, bloqueios de rede, restrições regionais ou erro do player. oEmbed bem-sucedido não resolve essas incógnitas.

</details>
