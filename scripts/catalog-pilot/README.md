# Piloto de catálogo — lote de 20 jogos

Experimento isolado, sem banco do produto, credenciais, API paga de IA ou subprocesso LLM. A seleção do lote, dos IDs e de algumas fontes é assistida. Coleta e renderização são programáticas; isso não comprova descoberta totalmente autônoma.

<details><summary>Executar e revisar</summary>

Use uma pasta nova em `Outputs/`, com caminho absoluto:

```sh
node scripts/catalog-pilot/collect.mjs /caminho/novo-lote
node scripts/catalog-pilot/supplement.mjs /caminho/novo-lote
node scripts/catalog-pilot/refine.mjs /caminho/novo-lote
node scripts/catalog-pilot/current-store-cover.mjs /caminho/novo-lote Q115641620
node scripts/catalog-pilot/render.mjs /caminho/novo-lote /caminho/novo-lote/index.html
node --test scripts/catalog-pilot/model.test.mjs
node scripts/catalog-pilot/verify.mjs /caminho/novo-lote/index.html /caminho/novo-lote
```

- `cohort-20.json`: vinte identidades novas, dez no grupo Steam e dez fora dele. O coletor não assume que estar no grupo Steam garante um vínculo utilizável.
- `results.json`: coleta inicial imutável ao concluir. Uma execução interrompida pode continuar se o manifesto for idêntico. Não executa atualizações periódicas.
- `supplement.json`: segunda passagem. Resolve páginas Nintendo por P12418; registra fontes alternativas assistidas para Stardew Valley, Outer Wilds e Fortnite.
- `refinements.json`: exceções editoriais deste lote. Escolha da página Switch de Breath of the Wild e trechos de sinopse para Portal 2/Bloodborne.
- `Q115641620-current.cover.json`: arte atual da Steam como alternativa à arte antiga de acesso antecipado. Só é aplicada ao HTML após uma decisão explícita no arquivo de revisão.
- `review.json`, opcional, é escrito **após inspeção**, com chaves QID e campos `coverVerified`, `trailerVerified`, `note`, `trailer: null` para rejeitar vídeo e `useCover` para selecionar um registro local de capa. Não gerar aprovações automaticamente. `trailerVerified` significa revisão de identidade/título/canal, não comprovação de reprodução integral.
- O renderer combina essas camadas sem alterar a coleta e recusa sobrescrever HTML existente. Pode gerar outra versão com novo nome sem consultar a rede. Não apaga artefatos anteriores.

Imagens são incorporadas uma única vez no HTML. O fundo desfocado e o fallback sem vídeo reutilizam o mesmo recurso, sem novas buscas. O player só é carregado por ação explícita em HTTP(S); no arquivo local, há link para o YouTube. O teste visual usa uma instância do Chrome já instalado e bloqueia rede: não valida reprodução.

</details>

<details><summary>Achados e limites deste lote</summary>

- A primeira coleta resolveu nove IDs Steam. O de Disco Elysium está depreciado no Wikidata e aponta para The Final Cut; não foi aceito automaticamente. A arte do site oficial também representa The Final Cut, deixando a edição em revisão.
- Microsites Nintendo podem falhar. P12418 fornece uma alternativa estruturada pela loja europeia. Mais de um ID requer desambiguar plataforma/edição; não escolher silenciosamente o primeiro.
- A URL padronizada de biblioteca da Steam pode continuar servindo uma arte antiga. Hades II retornou Early Access / The Warsong Update, embora a loja tenha uma arte atual. A inspeção detectou e substituiu essa candidata no HTML.
- Links de vídeo e títulos não bastam: a página de Animal Crossing inclui expansão/atualização; Fortnite retornou um trailer da fase original, inadequado para representar com segurança a descrição atual de battle royale. A revisão rejeitou esse vídeo.
- Descrições curtas podem ser publicidade, citações de reviews, textos genéricos ou estar em inglês. Portal 2 e Bloodborne receberam extrações assistidas, sem paráfrase. Não há tradução ou normalização editorial universal.
- Datas mostram evento, plataforma, região e precisão quando a fonte fornece esses campos. Ausência de qualificadores permanece explícita; não deduzir “lançamento global completo” nem usar datas com dia/mês inventados. Gêneros/plataformas ainda são dados da fonte, não uma taxonomia normalizada ou garantia de suporte atual.
- Os limites são por requisição (16 s, páginas até 4 MB, imagens até 8 MB, 24 MP decodificados, quatro sondagens de vídeo por jogo), com coleta sequencial e compressão em um thread. Não há download de trailers, press kits inteiros ou bancos completos. Falhas 403 não são contornadas.
- Métricas medem as chamadas registradas dos scripts. Excluem a conversa, buscas exploratórias, resolução inicial de IDs, inspeções e tentativas interrompidas antes do checkpoint. Não são uma estimativa completa de custo humano ou financeiro de produção.
- Fontes oficiais não equivalem a licença geral de redistribuição. Mídias continuam restritas ao teste privado; nada foi publicado no produto.

</details>
