# Refino de capas e trailers — pesquisa de 22/09/2026

> **24/11/2026:** as fontes adicionais de capa vertical (cápsula convencional da Steam como
> fallback, GOG, TheGamesDB, outras Wikipédias), os pacotes de edições, a nova política de título
> dos trailers e a validação oEmbed com o YouTube bloqueado estão em
> [Enriquecimento em lote](catalog-enrichment.md). O texto abaixo é a pesquisa original.

É possível melhorar a cobertura sem LLM em cada jogo. A recomendação é corrigir o primeiro passe e reservar um segundo passe limitado para lacunas. Os testes de pesquisa abaixo foram isolados: **não substituíram imagens nem trailers da v0**. Após autorização posterior, essa política foi integrada e aplicada a 12 jogos no ambiente local: seis capas melhoradas e um trailer adicionado. [Resultado operacional atualizado](catalog-local-mvp.md). Encontrar mídia não equivale a autorizar sua publicação comercial.

<details><summary>Checkpoint preservado e escopo</summary>

- Commit `b5f33a5`, tag anotada `v0-stable`, branch `feat/public-platform-monorepo`; sem push.
- A tag preserva código/documentação. O catálogo gerado, ignorado pelo Git, está no arquivo local `.local/catalog-checkpoints/v0-stable-20260922.tar.gz`, contendo `catalog.json`, `priority-index.json`, `covers` e `audit.json`. Não é backup de banco Supabase.
- SHA256 do arquivo: `74a6c9595594d2c2bf756fa659655ad8ef1d23f390a7489ebd12e6a6aeb633ca`.
- O hash do `catalog.json` atual confere com o arquivado: `4475ef2ea730e6d7c822b0d28aeea4efdbba9ad10582f2dbe963295e4a749d81`.
- Nomes, sinopses e metadados atuais foram considerados satisfatórios pelo usuário; não são alvo deste refino. Nota e duração **poderão vir dos próprios usuários futuramente**; não constituem requisito de coleta externa agora. Galeria continua adiada.
- Preferência: arte vertical oficial limpa; box frontal com marca do console é alternativa aceitável, não a primeira escolha. Não cortar elementos importantes nem remover marcas para simular uma arte limpa.

</details>

<details><summary>Capas: o que falha hoje e o que funcionou</summary>

O coletor aceita a primeira imagem utilizável. Depois de obter uma imagem horizontal da Steam ou da página oficial, normalmente nem procura alternativas. Além disso, a validação Nintendo privilegia `og:title`, que frequentemente contém um slogan, enquanto o título real aparece em `<title>`. É necessário decodificar entidades HTML corretamente e comparar mais de um campo, mantendo a validação da edição.

O probe `scripts/catalog-media-refinement/covers-probe.mjs` reutilizou as identidades e o cache de entidades do catálogo. Em **12 jogos, dez tiveram ao menos um candidato vertical**; isso inclui capas já verticais na v0, não dez melhorias novas, e não é taxa representativa dos mil jogos.

| Amostra                                                             | Resultado observado                                                                                                                                                      |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pokémon Legends: Arceus                                             | Box vertical 998×1638 na página oficial de compra; contém embalagem e marca Switch. A página foi descoberta por pesquisa assistida; a extração da imagem foi automática. |
| Zelda TOTK                                                          | Arte vertical limpa 268×372 na Wikipedia vinculada à identidade. Visualmente conferida; resolução modesta e direitos próprios do arquivo, não licença CC0 do Wikidata.   |
| Metroid Dread                                                       | Candidato vertical 268×372 na Wikipedia.                                                                                                                                 |
| God of War (2018), Hades II, Elden Ring, Hollow Knight              | Quatro capas de biblioteca 600×900 indicadas pela resposta atual da loja Steam, obtidas com uma consulta agrupada de metadados e downloads individuais.                  |
| Shadow of the Colossus (PS2), Demon’s Souls (PS3), Bloodborne (PS4) | Candidatos verticais na Wikipedia; Shadow e Demon’s Souls já tinham arte vertical na v0. Correspondência por QID evita confundir originais com remakes.                  |
| Super Mario Odyssey, Astro’s Playroom (PS5)                         | Nenhuma capa vertical obtida neste ensaio limitado. Não significa que não existam.                                                                                       |

**Armadilha importante da Steam:** adivinhar a URL antiga `library_600x900_2x.jpg` devolveu Hades II com “Early Access”. Já o manifesto atual retornou caminhos versionados distintos para cada asset; sua capa foi inspecionada e não tinha esse selo. Portanto, não basta receber HTTP 200 e uma imagem vertical.

O endpoint observado foi `IStoreBrowseService/GetItems/v1`, com `include_assets`, IDs agrupados e validação de `appid`/nome. Usamos `assets.asset_url_format` e `library_capsule_2x`, sem deduzir o hash da capa a partir do header. **É uma interface pública observada da loja, não um contrato de API de terceiros com estabilidade/SLA verificados.** Deve ficar isolada em adapter com cache, fallback e falha controlada. Os papéis dos assets de biblioteca são documentados pela [Steamworks](https://partner.steamgames.com/doc/store/assets/libraryassets); a documentação não concede uma licença geral de reutilização das imagens.

Fontes concretas: [compra oficial de Arceus](https://legends.arceus.pokemon.com/en-us/shop/), [box frontal](https://legends.arceus.pokemon.com/en-us/assets/buy-retail.png), [artigo de TOTK](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Tears_of_the_Kingdom). A Wikipedia não deve ser confundida com Wikimedia Commons: uma capa pode ser não livre e estar hospedada só na Wikipedia.

</details>

<details><summary>Trailers: extração, seleção e validação são problemas diferentes</summary>

- Arceus tinha um vídeo inglês na própria [página original já preservada na proveniência](https://legends.arceus.pokemon.com/en-us/). O parser ignorava `data-video`. A extração + oEmbed exigiu **duas requisições e 28.845 bytes**. O vídeo é uma apresentação das evoluções finais, chamada de trailer pela [Nintendo](https://www.nintendo.com/us/whatsnew/a-new-trailer-for-pokemon-legends-arceus-is-here/); não é necessariamente o melhor overview do jogo.
- A P856 antiga `legends.pokemon.com` hoje redireciona a Legends Z-A. Reusar uma fonte histórica específica é melhor que seguir cegamente o endereço atual.
- TOTK **já tinha** o trailer `2SNF4M_v7wc` na v0. Neste turno confirmou-se título/canal por oEmbed, não a reprodução dentro da UI. Não há evidência para atribuir um eventual problema do player à coleta.
- O portal de God of War devolveu 29 IDs, mas os dois primeiros eram bastidores. Hoje validamos só os dois primeiros candidatos; precisamos classificá-los antes de gastar validações, com edição, aliases, contexto da página, idioma e canal oficial.
- Breath of the Wild teve trailers oficiais japoneses; Hades II já possui launch trailer; Miles Morales teve um trailer recap confirmado. Idioma e tipo de vídeo devem aparecer como qualidade, não ser confundidos com cobertura ideal.

Os seis jogos e evidências estão em [Trailers — ensaio isolado](../scripts/catalog-media-refinement/TRAILERS-RESEARCH.md). **Nenhum vídeo foi reproduzido ou baixado neste ensaio.** oEmbed comprova metadados de um candidato, não que ele tocará no app. A próxima homologação precisa de reprodução real, além de verificar `status.embeddable`, canal e restrições quando houver API disponível. [Campos da API](https://developers.google.com/youtube/v3/docs/videos).

Para lacunas, proponho indexar uploads de um conjunto curado de canais oficiais e procurar títulos localmente, em vez de fazer uma busca remota por jogo. `playlistItems.list` lista até 50 itens por chamada; 5.000 uploads exigem aproximadamente 100 páginas, além de obter o canal e validar candidatos. A API documenta hoje 100 chamadas diárias de busca e 10.000 unidades para os demais endpoints. **O índice de canais não foi testado com chave**: é a próxima hipótese, não resultado demonstrado. [Listagem](https://developers.google.com/youtube/v3/docs/playlistItems/list), [cotas atuais](https://developers.google.com/youtube/v3/getting-started).

O cache de metadados da API precisa seguir suas regras de atualização/remoção, inclusive a janela de 30 dias aplicável aos dados não autorizados. Manter o trailer editorialmente escolhido não significa congelar para sempre os metadados retornados pela API. [Políticas YouTube, III.E.4](https://developers.google.com/youtube/terms/developer-policies).

</details>

<details><summary>Estratégia, custo e próximos testes</summary>

1. **Primeiro passe:** corrigir identificação de página e atributos de vídeo; preferir asset vertical atual, com identidade da edição validada. Um banner não encerra a procura se a mesma resposta já oferece uma capa melhor. Ordenar vídeos por relevância antes de validar um pequeno conjunto.
2. **Refino seletivo:** executar só quando faltar trailer, houver arte horizontal/baixa resolução ou evidência de mídia inadequada. Reusar o cache e consultar poucas páginas relacionadas, como compra/presskit, sem crawl aberto. Sugestão inicial: teto de seis páginas e três validações de vídeo por jogo, ajustado pelo piloto; respeitar cooldown e limites por fonte.
3. **Publicação separada:** guardar candidatos, origem, dimensões, enquadramento, versão e motivo da seleção. Preservar mídia aprovada até confirmar que a alternativa é realmente melhor. Nunca trocar automaticamente o original pelo remake, box errado, bastidores ou campanha antiga só por serem verticais/oficiais.
4. **Manutenção:** não refazer capa/sinopse/trailer bons periodicamente com LLM. Refazer seleção por falta/erro, link quebrado ou transição relevante de pré-lançamento/Early Access para lançamento. Atualização programática dos metadados segue separada. Exceções ambíguas vão para revisão humana/LLM, com orçamento, não para um loop infinito.
5. **Validação antes de aplicar aos mil:** comparar primeiro/refino em lote estratificado Steam, Nintendo, PlayStation e retrô; contar melhorias reais, identidade incorreta, trailers reproduzíveis, chamadas, bytes e tempo. Regressão deve preservar os bons resultados existentes. Depois ampliar gradualmente com checkpoints.

**Custo medido, não estimativa de serviço:** os probes não chamaram LLM/API paga nem usaram chave. Pesquisa e escolha de fontes tiveram assistência do agente; não devem ser anunciadas como descoberta integralmente autônoma. A rodada principal de trailers usou 30 requisições, 1,19 MB e 33,6 segundos para seis jogos. Rodadas adicionais de Arceus elevaram esse ensaio a 35 requisições e 1,47 MB. A última rodada de capas usou 17 requisições, 1,60 MB e 40 acertos de cache; **não representa um lote frio completo**. Somadas as quatro iterações do probe de capas registradas nesta pesquisa: 72 requisições e 9,24 MB, excluindo buscas web e uma consulta exploratória separada à Steam. Não é benchmark de processamento diário de mil jogos.

A inferência é que o custo incremental será principalmente rede e manutenção dos adapters, não tokens. O manifesto Steam pode ser agrupado, enquanto o refino só consome orçamento dos jogos incompletos. Rodar tudo novamente para cada atualização desperdiçaria esse ganho. A capacidade de mil jogos/dia com esta qualidade ainda precisa ser medida; não há garantia de cobertura universal, disponibilidade das fontes ou dispensa de revisão.

Alternativas pesquisadas não resolvem automaticamente tudo: MobyGames oferece catálogo de capas, mas exige avaliar plano/termos comerciais; SteamGridDB oferece arte comunitária, que não equivale a arte oficial nem prova direitos de uso. Não contratar nem tornar esses serviços dependência neste teste. [MobyGames API](https://www.mobygames.com/info/api/), [SteamGridDB API](https://www.steamgriddb.com/api/v2).

</details>

<details><summary>Reprodução leve e arquivos do experimento</summary>

Na raiz do checkout, usando o snapshot/cache já existente:

```sh
node --max-old-space-size=256 scripts/catalog-media-refinement/covers-probe.mjs
node --test scripts/catalog-media-refinement/*.test.mjs
```

Capas e resultado ficam em `.local/catalog-media-refinement/covers/`; o probe não escreve no catálogo aprovado. Resultados de trailers ficam em `.local/catalog-media-refinement/trailers/`, com nomes por execução. O teste de capas mantém apenas o `results.json` mais recente e cache de respostas; copiar o resultado antes de comparar uma nova rodada. Os scripts são protótipos de pesquisa, não um worker pronto para produção.

Recursos: execução serial, heap limitado, Sharp com concorrência 1 e cache interno desativado, respostas/imagens limitadas por bytes/pixels, sem browser, container ou servidor adicional. A tag não inclui estes scripts posteriores nem este relatório. Produção permanece intocada.

</details>
