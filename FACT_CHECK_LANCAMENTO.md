# Fact-check de produtização e lançamento

> Documento temporário de implementação, teste e verificação. Não substitui a
> documentação definitiva de arquitetura, produto, privacidade ou operação.

- Atualizado em: 2026-10-04
- Estado: entrega local consolidada na branch `feat/public-platform-monorepo`; lançamento/homologações externas pendentes, detalhados em `IMPLEMENTACAO_LANCAMENTO.md`
- Regra de uso: nenhum item pendente pode ser tratado como decisão implícita
- Regra de dados: o Supabase existente é produção e todos os dados atuais devem ser preservados

<details><summary>04/10/2026 — modo noturno sem LLM, substitui supervisão anterior</summary>

Usuário pediu suspender LLMs e prompts de supervisão para preservar sua cota. Continuação
agendada para 23:55 cancelada; executor anterior interrompido pelo Harbor, dados preservados.
O lote dos 649 continua exclusivamente com coleta e refino automático V3, serial, guardas
de 1 GB disco/1,5 GB RAM. `--no-llm` impede revisão/aplicação LLM; `--stop-at
2026-10-05T06:00:00-03:00` encerra ao atingir 6h de Fortaleza em 05/10, ou antes se drenar
o trabalho elegível. Falhas de recursos/fontes podem deixar pendências no checkpoint.
Revisões já existentes permanecem guardadas, sem serem declaradas concluídas ou reaplicadas.
Não agendar novos prompts nem retomar LLM automaticamente após renovação de limites.
Testes cobrem modo sem LLM preservando revisão pendente, recusa de prazo inválido e saída
imediata após prazo expirado; não se simulou a passagem real da noite.

</details>

<details><summary>04/10/2026 — autorização do lote fechado de 649 e blur mais leve</summary>

Após a pausa abaixo, o usuário autorizou buscar os 649 jogos recém-admitidos, tentar refino
automático V3 e executar revisão visual/Refino LLM. Não autorizou uma retomada indiscriminada
do lote anterior. A seleção existente abrange 1.303 identidades distintas em 24 grupos; 649 é
somente o incremento, não toda a curadoria. Nesta execução não se ampliou novamente a lista:
priorizou-se concluir os títulos já selecionados. Os 109 antigos não ready mantêm prioridade,
mas não pertencem ao novo lote fechado.

O manifest imutável `.local/catalog-mvp/platform-cohort-649.json` vincula UUID/QID; o novo
ambiente Harbor `catalog-cohort` executa coleta, V3, revisão visual Luna high e aplicação
validada em microbatches seriais. `catalog-rollout` e `catalog-review` anteriores permanecem
parados. Nenhuma mudança em produção/dados sociais. Ver operação e limitações em
[`scripts/catalog-mvp/REVIEW.md`](scripts/catalog-mvp/REVIEW.md); execução iniciada não equivale
a 649 fichas concluídas. Resultados devem ser aferidos no checkpoint/auditoria local.

Supervisão 04/10 às 23:38: 30/649 ready e V3; 20 decisões passaram pelo aplicador,
19 permaneciam como revisão visual válida do conteúdo atual. Uncharted 2 teve candidato
de trailer rejeitado por identidade e voltou à revisão por fingerprint alterado; não está
resolvido. Terceiro microbatch em revisão, executor saudável, sem erro de coordenação.
Ganhos aplicados: trailers de Liberty City Stories, Vice City Stories e Super Mario 64 DS;
cinco imagens de Demon's Souls (remake PS5), uma de Counter-Strike e três de Zelda NES.
Inspeção visual adicional da folha local `review/sheets-1791167952309/covers-001.webp`
confirmou correspondência aparente dessas três galerias: Zelda inclui tela de título e
game over, não apenas gameplay. Counter-Strike permanece com uma imagem; uma segunda URL
deu 404. Chinatown Wars teve duas imagens rejeitadas por resolução. São pendências, não
correções concluídas. Reprodução externa dos trailers continua sem teste.
Recursos: aproximadamente 15 GiB livres em disco e 8 GiB RAM disponível; guardas mantidas.
Cota Codex consultada às 23:37: 15% restante na janela de sete dias; execução mantém
Luna high/conta CLI e deve preservar checkpoint se houver indisponibilidade de cota.

O fundo decorativo da capa sem trailer passa de blur 24 px para 6 px, preservando a capa
inteira, o preenchimento lateral e o preto a 55%, conforme correção visual do usuário.
Verificação: 26 testes unitários relevantes passaram (25 iniciais e um novo de isolamento do
lote); smoke de navegador passou em retrato desktop/mobile estreito/altura limitada, arte
horizontal, capa ausente e preservação do player de Hades. Inspeção visual da captura mobile
confirmou fundo menos desfocado; reprodução externa do trailer não foi testada.

Início confirmado pelo Harbor às 23:20 de 04/10, unidade `harbor-a0a6ed904e2f90df.service`.
Primeiro checkpoint observado: 7/649 ready com tentativa V3, 642 ainda sem conteúdo;
total global 1.442 ready. Revisão LLM do novo lote ainda pendente nesse snapshot. Não é
contagem final nem promessa de conclusão sem limitações das fontes.

</details>

<details><summary>04/10/2026 — pausa solicitada e nova prioridade de cobertura</summary>

O usuário considerou o resultado atual suficiente e pediu para parar a expansão/refino anterior.
Os ambientes Harbor `catalog-rollout` e `catalog-review` estão parados, sem PIDs; a continuação
automática anterior foi cancelada. Isso substitui a ordem anterior de perseguir 1.500 ready até
conclusão, mas não transforma trabalho pendente em concluído. Fullstack/auth continuam disponíveis
em `http://127.0.0.1:43122`, sem alterações em produção ou dados sociais.

Snapshot após a parada: 2.000 identidades, 1.435 ready, 1.454 fichas com imagem ou descrição,
806 tentativas V3, 481 jogos com cinco imagens e 415 com URL de trailer. URL não comprova playback;
revisões/propostas ainda não aplicadas e problemas registrados abaixo permanecem pendentes.

Novo pedido: sem vídeo, mostrar a capa inteira e, para retratos, preencher as laterais com uma
duplicata ampliada/desfocada sob preto a 55%. Implementado na ficha real e verificado com um navegador
serial: Chrono Trigger vertical em desktop/mobile, Super Mario World horizontal, imagem indisponível
simulada apenas no navegador e preservação do player de Hades (sem testar reprodução externa).
`scripts/catalog-mvp/verify-cover-fallback.mjs` registra a verificação; decoração não participa da
árvore acessível e não altera a galeria. A UI usa a capa existente, não inventa arte horizontal.

A base `.local/catalog-mvp` está no SSD interno NVMe (`/dev/nvme0n1p2`), não no externo
`/mnt/SSD500`. Medição antes da nova fila: 667 MiB, incluindo 275 MiB de cache, 199 MiB de
screenshots, 69 MiB de capas, 75 MiB de benchmarks e 29 MiB de revisão; `catalog.json` ocupa
9,4 MiB. Backups do catálogo: 70 MiB; piloto de galeria: 16 MiB. Não houve transferência ou limpeza.

A nova seleção de principais títulos por console/PC serve para admitir e priorizar identidades
para uma coleta futura, não autoriza retomar coleta ou Refino LLM. A seleção precisa distinguir
ready, enfileirado, presente apenas no índice e identidade ainda não resolvida. Popularidade/vendas
e impacto cultural são critérios de curadoria, não uma promessa de censo de todos os jogos Nintendo.

Aplicação da [seleção por plataforma](docs/catalog-platform-coverage.md): 1.440 referências em
24 grupos, 1.303 identidades distintas resolvidas e 14 referências ainda aguardando desambiguação.
545 identidades selecionadas já estavam ready; 649 novas foram admitidas e 109 existentes não ready
entram na frente de aquisição, alternando plataformas. Total local após admissão: 2.649 identidades,
mantendo 1.435 ready; índice agora com 10.324, sem perder os 10.000 originais. Todos os 2.000 registros
anteriores foram preservados, inclusive seus conteúdos/mídias; apenas prioridades de aquisição
pendentes podem mudar. Backup anterior em `.local/catalog-mvp/platform-coverage-backups/`.
O leitor do índice aceita até 20.000 identidades, mantendo teto de 16 MB; o snapshot preenchido
continua limitado a 10.000 registros/32 MB. Os 19 testes de índice/fila/projeção passaram. A pasta
do catálogo passou a aproximadamente 680 MiB, incluindo o novo backup. Coleta e Refino LLM continuam
parados: admissão na fila não publica ficha vazia nem executa enriquecimento.

</details>

<details><summary>Autorização posterior e execução local</summary>

O usuário autorizou implementar todos os marcos localmente, converter o monorepo, escolher os 100
jogos iniciais e desligar a IGDB nesta versão. O baseline foi commitado como `ac07edf` antes das
mudanças. Entradas necessárias do responsável ficam para a entrega final; isso não converte preços,
contratos, políticas ou recursos cloud pendentes em decisões aprovadas.

Nesta branch, o cutover local foi antecipado por essa autorização: não existe adapter IGDB ativo nem
shadow mode contra o provedor externo. A preservação de identidades legadas usa mapeamento explícito
entre UUID do catálogo e `games.id`, sem unir jogos apenas pelo título. Reconciliação de produção,
direitos sobre mídia legada e observação de tráfego após deploy continuam obrigatórias.

Defaults reversíveis de desenvolvimento: 10 membros gratuitos incluindo o criador; ciclos de 30 dias,
faixa 7–90 dias, transição manual e fuso configurável; biblioteca privada; membros podem convidar salvo
restrição do admin. Preço premium e cobranças reais continuam desativados até decisão/configuração.
Estes defaults não encerram as pendências comerciais e de política listadas abaixo.

Os checkboxes deste documento não são automaticamente concluídos pela existência de código. O registro
de implementação distingue testes executados, integrações preparadas e homologação ainda necessária.

Primeira rodada de 22/09: [MVP local de 100 jogos](docs/catalog-local-mvp.md) integrado às URLs do Clube do Jogo,
com tema padrão e mínimo de nome, capa/arte, sinopse e plataformas. O novo coletor não chama LLM;
preserva os UUIDs e textos básicos anteriormente pesquisados/revisados, além da proveniência dos
pilotos de mídia importados. Completude não representa aprovação editorial ou autorização comercial.
A experiência usa snapshot/capas locais e estado pessoal/clube separado no navegador, sem alterar
produção. Os downgrades, operação, limites por fonte e próximos passos estão no documento vinculado;
esta integração leve não homologa login, membros, votação ou os demais fluxos sociais reais.

Ampliação autorizada posteriormente: formar uma diretriz de 10 mil jogos conhecidos, priorizando
clássicos, popularidade atual e lançamentos/anúncios famosos, com variedade Steam/não-Steam e retrô,
e executar enriquecimento de 1.000 para teste na UI real. O índice de 10 mil foi gerado e versionado,
usando sitelinks e atenção recente na Wikipedia como heurísticas declaradas — não ranking universal
comprovado. O lote dos 1.000 foi executado: **986 completos e 14 em revisão**, sem jobs aguardando
coleta, no fechamento de 22/09. Cem fichas anteriores foram preservadas e 900 adicionadas; totais
posteriores devem ser lidos do status, não presumidos pela seleção. Naquela rodada, a galeria ficou adiada; quatro campos mínimos
continuam nome, capa/arte, sinopse e plataformas, com trailer opcional e sem manutenção contínua por LLM.

O ambiente `fullstack` 43122 usa agora login, RLS, clubes e biblioteca pessoal reais no Supabase
isolado 54381/54382, com adapter de arquivos para o catálogo. O E2E confirmou login, ficha direta,
backlog persistido, ciclo/voto e isolamento entre dois clubes; tema original e pagamentos desligados.
Na rodada final, Fruit Ninja recém-coletado também foi projetado pela API real sem reiniciar o app.
Auditoria de imagens: 989 WebP decodificáveis (~24 MB), nenhum hash repetido; 111 trailers candidatos,
sem teste de reprodução generalizado. Foram 42 testes determinísticos aprovados. O coletor automático
não chamou LLM; revisões assistidas e os dados herdados do piloto são distinguidos dessa medição.
Produção não foi migrada. Redirects de QIDs foram reconciliados preservando os 100 UUIDs originais;
homônimos não são deduplicados por nome. A migration que permite títulos iguais foi aplicada só
localmente. [Operação, limitações e downgrades](docs/catalog-local-mvp.md) registram o que falta antes
de promover essa integração, inclusive direitos de mídia, catálogo Studio e atualização agendada.

Checkpoint estável solicitado em 22/09: commit `b5f33a5`, tag local anotada `v0-stable`, sem push.
O snapshot ignorado pelo Git foi arquivado separadamente; localização/hash constam na
[pesquisa de refino de mídia](docs/catalog-media-refinement.md). Os probes posteriores não alteraram
o catálogo aprovado. O usuário aceita a v0 e pede mais fidelidade em capas verticais e trailers:
preferir arte oficial limpa; box frontal com marca do console é fallback aceitável. Nomes, sinopses
e metadados atuais estão satisfatórios. Nota e duração poderão vir dos próprios usuários futuramente,
sem obrigatoriedade de coleta externa agora. Após autorização, primeiro passe e comando seletivo
`refine` compartilham a política de mídia; o lote local de 12 jogos alterou seis capas e adicionou
o trailer de Arceus, com 50 requisições/6,98 MB e zero chamadas de LLM no coletor. Os mil registros
preservaram metadados/sinopses e jobs; versões aumentaram só nos seis jogos alterados. Cinquenta
testes determinísticos passaram. Não houve refino dos mil nem implantação do índice de canais
YouTube, que ainda requer chave/homologação. [Operação atual](docs/catalog-local-mvp.md).
Naquela rodada, a galeria continuou adiada; reprodução e direitos de mídia são validações separadas da extração.

Benchmark autorizado em seguida: mais **250 refinos** concluídos em **14 min 20 s**, 775 requisições,
~60 MB recebidos, ~59,6 MB de crescimento em disco e pico de RAM do worker ~311 MB (monitor medido
separadamente, ~104 MB). Foram obtidas 124 capas verticais; cinco trailers foram selecionados e um
falso positivo de skins de LoL foi retirado, deixando **quatro trailers adicionais**. Filtro e teste
de regressão corrigidos. Dados não relacionados a mídia e jobs preservados nos mil registros.
Restam 715 elegíveis não tentados; estimativa linear ~41 min, não benchmark executado desses 715.
A medição e sua correção de qualidade estão detalhadas na [operação local](docs/catalog-local-mvp.md).

Autorização seguinte: executar o refino restante para inspeção no ambiente local. A contagem efetiva
foi confirmada em 715 elegíveis (e não 750 novas tentativas), mantendo jogos já adequados/tentados.
O usuário condiciona tornar essa estratégia o novo padrão à sua aprovação após testar: execução
local não equivale a promoção de release, nova tag estável ou homologação de produção.

Execução adicional pausada em 22/09 por limite de uso do provedor: 125 jogos concluídos e um parcial,
69 capas alteradas e dois trailers adicionados; restam 590 elegíveis. Uma pausa anterior por memória
foi retomada em lotes de 50. Dados não relacionados à mídia/jobs preservados; worker encerrado.
Estado e retomada: [handoff do refino](docs/HANDOFF_REFINO_2026-09-22.md).

Pedido subsequente: ampliar o catálogo local de 1.000 para 2.000 jogos, usando o próximo recorte de
mil identidades distintas do índice de 10 mil, depois de concluir os 590 refinos pendentes. A coleta
dos novos mil deve usar a política nova de mídia no primeiro passe e refinar lacunas; trailers novos
exigem revisão de contexto. Execução agendada para a recuperação do orçamento do provedor; nenhum
worker foi iniciado durante a janela em 2%. Isso não altera a tag estável nem aprova o novo padrão.

Checkpoint local de 08/09: 100 fichas básicas pesquisadas/revisadas/publicadas, com proveniência;
sem mídia licenciada, duração ou nota agregada. PostgreSQL separado, restore nativo e transporte
JSONL gzip v2 verificados; armazenamento S3 preparado e testado com fixture local, não contratado.
O enriquecimento v4 foi validado com Hades: 23 afirmações, três mídias candidatas independentes e um
trailer, revisão adversarial limpa após oito URLs verificadas e decisão humana ainda pendente. Dois
arquivos não livres estão corretamente como `needs_permission`; nenhum byte de mídia foi baixado.
Os checks marcados abaixo referem-se somente à homologação local indicada no registro de implementação.

</details>

<details><summary>Atualização de 04/10: galeria, refino automático e Refino LLM</summary>

O usuário retomou a galeria: quer capa e cinco imagens distintas do jogo, com trailer quando existir.
Jogos modernos/Steam e jogos de outros consoles ou retrô devem receber estratégias próprias; ausência
de trailer histórico não autoriza inventar um vídeo. Priorizar coleta e refino programáticos. A terceira
passagem se chama **Refino LLM**, é adicional e seletiva; manutenção recorrente continua sem LLM.
Nesta rodada o usuário autorizou executar também essa terceira passagem nos jogos marcados após
inspeção, usar subagentes/revisão adversarial e recursos Codex disponíveis até 23h segundo seu relato, preservando a
restrição de baixo consumo de recursos locais.

Objetivo corrente: pelo menos 1.500 fichas utilizáveis e refino do acervo coletado. Já existem 2.000
identidades admitidas pelo pedido anterior; não excluir as restantes para simular um catálogo de 1.500.
Identidade listada, ficha com os quatro campos mínimos e mídia refinada são contagens diferentes.
O rollout desta rodada ainda está em execução; não registrar todos os jogos como coletados, vistos ou
revisados por LLM apenas porque o código ou a fila existem.

Implementado localmente:

- Primeiro passe e `refine` compartilham descoberta de mídia. Galerias vêm de Steam, páginas oficiais
  Nintendo/Pokémon e acervos TheGamesDB/LaunchBox, com verificações de jogo, plataforma e ano nos
  acervos. A seleção mantém candidatos adicionais para substituir falhas e duplicatas; publicação
  aceita até cinco imagens, com WebP, limite de dimensões, hash e deduplicação visual aproximada.
- I/O reutiliza limites de bytes, tempo e requisições, cooldown, bloqueios de rede privada e checkpoints.
  Imagens ficam em `screenshots/{UUID}/{SHA256}.webp`, com proveniência independente de IGDB/RAWG.
  O endpoint local só entrega arquivos associados à ficha. O adapter e a projeção SQL preservam UUIDs;
  alterações de mídia incrementam revisão. Galeria aparece nas fichas fullstack e simplificada.
- Auditoria, lotes e decisões ficam em sidecars `review/`. Motivo para revisão não significa execução
  de IA. Decisões registram modelo, effort, execução, evidência, nota e inspeção visual realmente feita.
  `apply-review` valida o fingerprint da ficha e os candidatos, baixa/comprime mídia pelo I/O guardado
  e registra resultados; proposta registrada não equivale a alteração aplicada. Substituir galeria exige
  aprovação e evidência visual específica, e só troca a seleção se todos os candidatos forem válidos.
- `/mvp/review` oferece leitura de auditoria, filtros, galeria n/5, etapas, notas, decisões e execução do
  Refino LLM. Funciona somente em desenvolvimento/host local, com `LOCAL_CATALOG_MVP=true` ou
  `CATALOG_SOURCE=local-file`; não substitui o Catalog Studio PostgreSQL nem inicia agentes pela UI.

Smoke fullstack local executado com Hades (Steam) e MediEvil (acervo retrô): cinco imagens por ficha
servidas pela API, diálogo de galeria e navegação, layout móvel sem overflow e `/mvp/review` funcionando,
sem erros de runtime no cliente. Foi usado um navegador/uma página; players externos ficaram fora do teste.
O proxy preserva autenticação/sessão, mas não cobra quota de busca para arquivos de mídia locais.

Piloto isolado de 20 jogos após os ajustes: 20 capas, 17 galerias com cinco imagens e 18 URLs de
trailer identificadas, sem comprovar reprodução. Bloodborne ficou com três imagens, Shadow of the
Colossus com três e Sonic Adventure com duas. O refino automático V3 busca trailers em acervos mesmo
após completar a galeria Steam e distribui até seis verificações oEmbed entre fontes; encontrou trailers
de Hollow Knight, Bloodborne e Breath of the Wild que antes escapavam da seleção.

O Refino LLM foi efetivamente executado por Codex CLI, conta local, `gpt-5.6-luna`/`high`, sem chave de
API paga. A busca web apresentou consultas vazias/bloqueadas; isso fica como limitação, não prova de
inexistência. Na base principal a primeira revisão encontrou candidatos novos para Sonic Colors e
Paper Mario: The Origami King; URLs e canais foram confirmados por oEmbed, mas aplicação e reprodução
são etapas separadas. Os comandos retomáveis estão em `scripts/catalog-mvp/REVIEW.md`.

Checkpoint de 04/10, 19:47 (Fortaleza): 2.000 identidades, 1.185 ready, 1.200 preenchidas e 50 tentadas
no refino automático V3. Os executores anteriores tinham encerrado apesar do checkpoint `running`;
foram retomados como ambientes persistentes Harbor `catalog-rollout` e `catalog-review`, sem duplicar
workers. A recuperação de um resultado bruto validou dez decisões sem nova chamada LLM; títulos de
trailer desconhecidos são aceitos apenas em `proposed`, com identidade ainda checada pelo título real
obtido via oEmbed. Testes de identidade, regressão e recuperação passaram (86 testes no total).

Dezoito decisões mais recentes foram processadas antes da retomada: os trailers de Sonic Colors e
Paper Mario foram aplicados. As cinco imagens propostas de Minecraft deram timeout; o trailer proposto
de Portal 2 foi rejeitado por identidade insuficiente. Nenhuma dessas duas propostas falhas alterou
mídia. Os demais resultados preservaram a mídia existente. Não confundir decisão processada com ganho
de mídia nem aprovação com reprodução confirmada. Há histórico de 20 decisões, não 20 jogos únicos
visualmente concluídos. O rollout e a inspeção do restante ainda não estão concluídos.

Supervisão de 04/10, 20:05: 1.193 ready, 1.210 preenchidas e 81 tentadas V3 no snapshot das 19:53;
87 galerias com cinco imagens e 166 URLs de trailer. O coletor havia parado por falta de margem de
recursos; com 3,2 GB de disco livres na retomada, voltou pelo Harbor sem reduzir guardas. Outro lote
LLM parou por propor vídeo HTTP para Left 4 Dead 2. Nove decisões válidas desse resultado foram
recuperadas, mantendo a decisão inválida rejeitada e pendente. O runner agora isola esse erro de
candidato por jogo, preservando os demais e o resultado bruto. 87 testes passaram. Inspeção visual
adicional da amostra Portal 2, Half-Life, Half-Life 2, Left 4 Dead 2, Counter-Strike 2 e Team Fortress 2
mostrou capas/galerias coerentes; Team Fortress 2 tem cenas de cenários semelhantes. Os novos resultados
LLM ainda aguardam aplicação após o rollout; estes números não significam conclusão do acervo.

Pendências concretas vistas nas amostras posteriores: Prey (2017) inclui Xbox 360 nos metadados, sinalizado
pelo revisor como incompatível com a edição; verificar a origem antes de corrigir. Max Payne tem capa
do original, mas as três screenshots são da adaptação Game Boy Advance, visualmente diferente da versão
principal de PC/consoles. A inspeção adicional do coordenador confirmou essa diferença. O LLM registrou
`incomplete`, sem aprovar substituição não vista; é necessário um refino focal com inspeção das novas
imagens e aplicação validada. Não contabilizar essas pendências como resolvidas apenas pela revisão.

O cache legado de páginas foi compactado com verificação byte a byte, recuperando aproximadamente
128 MB; apenas cópias regeneráveis equivalentes foram removidas, e os mesmos dados permanecem nos
arquivos gzip. Coleta/refino e CLI mantêm margem mínima de 1 GB em disco e controles de memória.

Ainda pendentes nesta rodada: concluir coleta até a meta, medir o refino do lote, inspecionar os resultados
do acervo e executar/aplicar as revisões LLM selecionadas. Provas de reprodução
de trailers e cobertura de cinco imagens por jogo precisam ser medidas, não presumidas. O índice de
canais oficiais YouTube e fontes autenticadas adicionais não foram entregues por esta integração.
Produção, publicação externa e a tag `v0-stable` não são promovidas automaticamente pelo rollout local.

</details>

<details><summary>1. Objetivo do produto</summary>

O Clube do Jogo deve deixar de ser um único clube privado e se tornar um produto público
mobile-first/PWA em que uma conta pode:

1. Criar, entrar, sair e alternar entre vários clubes.
2. Participar dos ciclos, indicações, votações e conversas de cada clube.
3. Manter uma biblioteca pessoal de jogos que não pertence a nenhum clube.
4. Comprar benefícios ou temas para presentear um clube do qual participa.

Existem dois contextos que nunca devem ser confundidos:

- **Conta pessoal:** backlog, favoritos, jogos em andamento/finalizados, avaliações,
  plataformas e anotações privadas.
- **Clube atual:** membros, cargos, convites, ciclos, indicações/votos, ranking,
  comentários, configurações, premium e tema da sala.

O backlog pessoal é global à conta. Trocar de clube não troca, duplica, esconde nem
reclassifica o backlog do usuário.

</details>

<details><summary>2. Decisões de produto confirmadas</summary>

### 2.1 Clubes e membros

- Uma conta pode estar em vários clubes e alternar entre eles.
- Usuários podem criar clubes próprios e convidar outras pessoas.
- O clube atual deve aparecer claramente no header/app bar/sidebar.
- Links compartilháveis e notificações devem identificar explicitamente o clube.
- O limite gratuito será maior que 5; a escolha final entre **8 ou 10 membros** está pendente.
- Clube premium comporta até **50 membros**.
- O criador deve contar no limite de membros; confirmar junto da escolha 8/10 antes de implementar.
- Papéis do clube: `owner`, `admin` e `member`.
- Administração interna da plataforma não pode reutilizar o papel de admin de clube.
- Recursos essenciais de segurança e moderação não podem depender de premium.

### 2.2 Votação e ciclos

- Gratuito: cada membro pode indicar/votar em até **3 jogos por votação**.
- Premium: o teto sobe para **10 jogos por pessoa**.
- Admins configuram o limite efetivo dentro do teto permitido pelo clube.
- Admins podem configurar duração/cadência do ciclo e outros detalhes operacionais.
- A duração padrão deve preservar a proposta “um jogo por mês”.
- A faixa exata de durações personalizadas e a transição automática/manual estão pendentes.
- Limites precisam ser aplicados no servidor/banco de forma transacional, não apenas na UI.

### 2.3 Premium do clube

- Qualquer membro pode pagar premium para um clube do qual participa.
- O benefício pertence ao clube e beneficia todos os membros.
- Direção inicial: compra pré-paga por período fixo, em vez de assinatura recorrente complexa.
- Durações candidatas: 1, 3, 6 e 12 meses; confirmar catálogo final.
- Uma nova compra estende o período premium já existente.
- Na primeira versão, o benefício não é transferível para outro clube.
- Se o comprador sair, o premium continua no clube até o fim do período adquirido.
- O vencimento nunca pode apagar dados ou expulsar pessoas automaticamente.
- Deve haver aviso antecipado e período de tolerância; duração e comportamento final estão pendentes.
- Benefícios confirmados:
  - até 50 membros;
  - teto de 10 jogos por pessoa na votação;
  - configurações ampliadas de ciclo/votação;
  - ausência de anúncios, caso anúncios sejam introduzidos no futuro.
- Preço do premium continua pendente. Valores discutidos anteriormente eram hipóteses, não decisão.
- AdSense não entra no lançamento inicial. Pode ser reavaliado depois de existir escala e uma
  política adequada de privacidade/consentimento.

### 2.4 Loja de temas

- O nome da funcionalidade é **Loja de temas**, não marketplace.
- Os temas são produtos próprios/curados; criadores externos, repasses e uploads de CSS não
  fazem parte do escopo inicial.
- Cada tema custa **R$ 3,00**.
- A licença comprada pertence permanentemente ao clube escolhido, não ao comprador.
- Qualquer membro pode presentear um clube do qual participa.
- Se o comprador sair, o tema permanece no clube.
- Admins escolhem o tema ativo do clube.
- Cada membro pode desativar o tema do clube e usar sua preferência pessoal por acessibilidade
  ou gosto.
- Aplicar um tema comprado não deve exigir premium além da própria compra do tema.
- Reembolso/chargeback precisa retirar ou invalidar a licença de forma auditável; política final
  de reembolso ainda deve ser definida.

Renomes confirmados:

| ID/referência atual          | Nome público novo   |
| ---------------------------- | ------------------- |
| `zelda` / Zelda Deluxe       | **Deluxe**          |
| `nier` / NieR: Automata      | **Retro Tech**      |
| `crossing` / Animal Crossing | **Ilha Pacífica**   |
| `ori` / Floresta de Nibel    | **Bosque Luminoso** |

O trabalho não termina no nome:

- remover símbolos, padrões, imagens, textos e nomes de arquivos ligados a franquias;
- substituir a Triforce e demais elementos reconhecíveis por arte original;
- ajustar a paleta quando necessário para reduzir associação visual direta;
- atualizar recompensas, screenshots promocionais, CSS, assets e metadados;
- migrar IDs persistidos com aliases temporários para não quebrar `localStorage` nem grants atuais;
- preservar a personalidade de cada tema sem sugerir afiliação com as franquias anteriores.

### 2.5 Catálogo de jogos

- Usuários autenticados não podem inserir/alterar diretamente o catálogo global de `games`.
- Busca e atualização de metadados passam por endpoints controlados no servidor.
- Uma interface refinada de curadoria/correção do catálogo pode ser criada posteriormente.
- A IGDB é somente uma ponte temporária para a versão atual. Não será exigida parceria comercial nem
  haverá dependência dela na arquitetura-alvo.
- Toda fonte de dados deve ficar atrás de uma abstração de provedor; nenhuma funcionalidade nova pode
  depender de endpoint, schema, disponibilidade, mídia ou ID exclusivo da IGDB.
- O identificador de domínio de cada jogo deve ser um UUID nosso. IDs da IGDB e de outras fontes são
  aliases externos opcionais em uma tabela de mapeamento, nunca chaves primárias ou estrangeiras do app.
- Jogos já relacionados a votos, ciclos, backlogs e anotações mantêm o UUID interno durante a troca de
  fonte; substituir o provedor não pode quebrar relações nem criar jogos duplicados.
- O catálogo próprio deve ser construído com fontes e licenças autorizadas. A transição não autoriza
  copiar em massa a IGDB ou republicar dados/mídias além do que os termos vigentes permitirem.

### 2.6 Imagens das anotações

- Não migrar imagens de anotações para Supabase Storage nesta etapa.
- Intenção expressa: continuar com armazenamento local por enquanto.
- **Pendência de confirmação:** hoje, contas autenticadas sincronizam `image_data_url` em base64
  para `game_notes` no Postgres. Antes da implementação, confirmar se “local” significa:
  1. imagens somente no IndexedDB/local do dispositivo; ou
  2. manter exatamente o comportamento atual, incluindo base64 sincronizado no Postgres.
- Até essa decisão, não ampliar o uso de base64 nem criar nova migração para Storage.

</details>

<details><summary>3. Navegação e separação de contexto</summary>

Estrutura-alvo:

```text
/                         site público/marketing
/entrar                   login e cadastro
/recuperar-senha          recuperação de conta
/convite/[token]          visualizar e aceitar convite
/clubes                   criar, entrar e alternar clubes
/c/[slug]/jogo-do-mes     clube selecionado
/c/[slug]/ranking
/c/[slug]/jogos
/c/[slug]/configuracoes
/conta                    conta e preferências globais
/meus-jogos               biblioteca pessoal global
```

Requisitos de UX:

- Desktop: seletor de clube no topo da sidebar.
- Mobile: nome/ícone do clube no app bar, com acesso rápido ao switcher.
- O seletor de ciclo é contextual ao clube e não deve competir com o switcher.
- Primeiro clube: onboarding em tela completa.
- Criação adicional: pode usar dialog/fluxo curto dentro do app.
- Convite mostra clube, remetente e membros antes da aceitação.
- Após login/confirmação, o usuário retorna ao convite original.
- Estado, caches e query keys devem conter `clubId`; trocar clube não pode reaproveitar dados
  visuais do clube anterior.
- Push e links compartilhados devem abrir `/c/[slug]/...` no clube correto.

Separação do backlog:

- “Meus Jogos” deve permanecer acessível fora de qualquer clube e comunicar “Sua biblioteca”.
- Adicionar/remover jogo do backlog é uma ação pessoal.
- Indicar/votar em jogo é uma ação do clube e não adiciona automaticamente ao backlog.
- A fonte “Amigos” dentro de um clube considera somente membros daquele clube e somente os dados
  pessoais que a política de visibilidade permitir.
- Uma pessoa presente em dois clubes não pode expor em A a atividade privada ou pertencente a B.

</details>

<details><summary>4. Modelo de dados mínimo</summary>

### 4.1 Globais/pessoais

- `profiles`: perfil público mínimo; e-mail não deve ser campo publicamente legível.
- `games`: catálogo global, escrito apenas por backend/curadoria.
- `backlogs`, `favorite_games`, `game_progress`, `user_platforms`, `game_notes`: por usuário,
  independentes de clube.

### 4.2 Por clube

- `clubs`
- `club_memberships` (`club_id`, `user_id`, `role`, status e timestamps)
- `club_invites` (token com hash, expiração, revogação, usos e e-mail opcional)
- `club_settings`
- `club_cycles` com UUID próprio; mês deixa de ser chave primária global
- `club_votes`/indicações com `club_id` e `cycle_id`
- `club_comments` e `comment_reactions` com `club_id` e `cycle_id`
- snapshots e eventos administrativos por clube/ciclo
- `club_audit_events`

### 4.3 Comércio e direitos

- `billing_customers`
- `purchases`/`checkout_orders`
- `billing_webhook_events` para idempotência
- `club_boosts` ou grants premium com início, fim, comprador, origem e status
- `club_entitlements` com limites efetivos calculados
- `theme_catalog`
- `club_theme_licenses`
- `club_theme_settings`

A aplicação deve consultar capabilities/entitlements (`max_members`, `max_votes_per_member`,
`ads_disabled` etc.), e não espalhar verificações `plan === 'premium'` pelo frontend.

</details>

<details><summary>5. Isolamento, autorização e segurança</summary>

Regras obrigatórias de RLS:

- membro só lê dados dos clubes em que possui membership ativa;
- membro removido perde acesso imediatamente;
- admin de um clube não administra outro;
- owner é o único que transfere propriedade, exclui clube ou controla ações sensíveis de billing;
- dados pessoais continuam acessíveis ao proprietário, sem depender de membership;
- service role só é usada no servidor e toda consulta administrativa recebe e valida `club_id`;
- políticas antigas baseadas apenas em `auth.role() = 'authenticated'` devem ser substituídas.

Limites e operações concorrentes devem usar RPC/transação/lock:

- entrada do último membro permitido;
- última indicação permitida;
- fechamento/troca de ciclo;
- extensão do premium;
- processamento duplicado de webhook;
- compra concorrente do mesmo tema.

Problemas atuais que precisam ser eliminados:

- leitura global de perfis, e-mails, votos, progresso, favoritos e backlogs;
- papel `admin` global em `user_roles`;
- `club_months.month` como chave global;
- escrita de `games` por qualquer autenticado;
- push de comentário enviado para todas as assinaturas da plataforma;
- queries e caches sem `club_id`;
- falta de rate limit nos endpoints de busca, convite, comentário e push.

</details>

<details><summary>6. Autenticação e contas</summary>

- Definir domínio canônico de produção em `NEXT_PUBLIC_SITE_URL`.
- Configurar `Site URL`, allowlist de redirect e templates no Supabase.
- Produção nunca pode cair silenciosamente para localhost.
- Permitir login com Google e Discord, mantendo e-mail/senha como fallback.
- Implementar recuperação e troca de senha/e-mail.
- Implementar página real de erro do callback.
- Preservar `next`/convite em login, cadastro e confirmação.
- Usar CAPTCHA/Turnstile e revisar rate limits do Supabase Auth.
- Usar SMTP e remetente próprios.
- Exigir/recomendar MFA para owners/admins e suportar recuperação segura.
- Permitir listar/revogar sessões, exportar dados e excluir conta.
- Aplicar política de senha superior ao mínimo atual de 6 caracteres.
- Não mostrar erros internos/brutos do provedor para o usuário.

</details>

<details><summary>7. Cobrança e fulfillment</summary>

- Checkout deve ser criado no servidor para usuário autenticado.
- O servidor valida que o comprador é membro do clube escolhido.
- `user_id`, `club_id`, produto e order ID devem ser vinculados de forma verificável.
- A página de sucesso nunca concede premium ou tema.
- Somente webhook assinado e idempotente concede/revoga benefícios.
- Tratar pagamento aprovado, pendente, falho, expirado, reembolsado e contestado.
- Nunca armazenar dados de cartão.
- Registrar auditoria de compra, grant, extensão, reembolso e chargeback.
- Tema custa R$ 3,00; taxa do processador e imposto precisam ser considerados antes do lançamento.
- Avaliar se compra avulsa de R$ 3,00 é economicamente viável após taxa fixa/percentual do meio de
  pagamento; bundles de créditos podem ser usados se necessário, sem mudar o preço nominal do tema.

</details>

<details><summary>8. Provedor de dados de jogos — fatos verificados</summary>

Verificado em 2026-08-15. Preços e termos podem mudar e devem ser reconfirmados antes do contrato.

| Provedor                                             | Uso comercial e preço publicado                                                                                                                                                                                                                                                                    | Adequação/risco                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **IGDB**                                             | O FAQ oficial declara a API gratuita para projetos comerciais e não comerciais. Uso comercial exige registrar parceria em `partner@igdb.com` e atribuição visível.                                                                                                                                 | Provedor transitório já usado pelo app, não fundação nem seed obrigatória do catálogo próprio. Não buscar parceria como requisito do produto: o lançamento comercial deve conseguir operar sem requests, credenciais, IDs ou mídias obrigatórias da IGDB. Enquanto ainda estiver em uso, respeitar os termos aplicáveis à fase atual. |
| **RAWG**                                             | A página anuncia Business por **US$ 149/mês**, até 50 mil requests. O cartão Free diz “não comercial”, enquanto os termos de 2021 e outra seção da própria página dizem que pequenos projetos comerciais podem usar até 20 mil requests/mês.                                                       | Boa API auxiliar, mas a contradição contratual, a proibição de redistribuição, a ausência de autorização clara para espelhamento permanente e o disclaimer de que a RAWG não é dona das imagens/dados impedem usá-la como fundação sem confirmação escrita. Download em massa aparece no Enterprise.                                  |
| **MobyGames**                                        | Bronze comercial publicado por **US$ 99,99/mês**, 1 request/s, com atribuição obrigatória e cache em servidor permitido.                                                                                                                                                                           | Alternativa comercial clara, mas não permite competir, reempacotar ou revender os dados. Os termos públicos do site proíbem grounding de LLM sem autorização escrita; o contrato da API teria de autorizar expressamente nosso uso.                                                                                                   |
| **Wikidata + Wikimedia Commons + curadoria própria** | Dados estruturados do Wikidata são CC0. Cada imagem do Commons possui licença e atribuição próprias. Sem assinatura de API.                                                                                                                                                                        | Menor custo financeiro, maior custo de engenharia/curadoria e cobertura inferior para capas, screenshots, trailers, notas e duração. Pode servir como fallback, não como substituto equivalente imediato.                                                                                                                             |
| **Openverse**                                        | API de busca de mídia Creative Commons/domínio público, sem custo publicado para o uso inicial. A própria documentação alerta que não garante a precisão da licença.                                                                                                                               | Boa descoberta adicional de imagens, inclusive itens vindos de Flickr e Commons. Cada resultado continua exigindo conferência na página original; não publicar só porque apareceu no índice.                                                                                                                                          |
| **Sites oficiais e presskits**                       | Desenvolvedores e publishers frequentemente oferecem imagens e pacotes de mídia; os direitos variam por titular e por pacote. Games Press permite uso comercial de materiais sob condições gerais, mas não garante que todo item esteja liberado e manda conferir restrições específicas/créditos. | Melhor fonte para mídia representativa e independente de agregadores. Sem licença explícita, manter `needs_permission`; não interpretar “oficial” ou “press” como autorização universal.                                                                                                                                              |
| **Giant Bomb**                                       | API de jogos está indisponível atualmente; histórico/termos são voltados a uso não comercial salvo permissão escrita.                                                                                                                                                                              | Não é alternativa implementável agora.                                                                                                                                                                                                                                                                                                |

Fontes oficiais:

- IGDB: <https://api-docs.igdb.com/> e <https://www.igdb.com/contact>
- RAWG: <https://rawg.io/apidocs> e <https://rawg.io/tos_api>
- MobyGames: <https://www.mobygames.com/api/subscribe/> e
  <https://www.mobygames.com/info/terms/>
- Giant Bomb: <https://giantbomb.com/api>
- Wikidata: <https://www.wikidata.org/wiki/Wikidata:Licensing>
- Wikimedia Commons: <https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia>
- Openverse: <https://docs.openverse.org/_preview/4859/api/reference/made_with_ov.html>
- Games Press: <https://www.gamespress.com/en-GB/Site/TermsAndConditions>
- Flickr API/atribuição: <https://www.flickr.com/services/developer/api/> e
  <https://www.flickr.com/services/developer/attributions/>

Direção recomendada:

1. Não pesquisar, copiar, comparar, citar ou obter mídia da IGDB/RAWG no gerador próprio; hosts e CDNs
   conhecidos ficam em denylist testada. O runtime desta branch já não chama a IGDB.
2. Construir o catálogo canônico próprio apenas com fontes aprovadas e proveniência por campo/arquivo.
3. Manter MobyGames somente como conector opcional futuro, condicionado a autorização escrita; nenhum
   provedor externo pode ser requisito para o funcionamento normal do produto.
4. Concluir a substituição da IGDB antes de depender de monetização ou marketing aberto. Se o uso
   temporário deixar de ser compatível com os termos da fase vigente, desativá-lo imediatamente.
5. Tratar Postgres, object storage, curadoria e proveniência como infraestrutura permanente do produto,
   independentemente de quais fontes auxiliares existam no futuro.

### 8.1 Estratégia de substituição da IGDB

Contrato de compatibilidade obrigatório:

- o app web consulta um `CatalogClient` nosso e recebe o schema canônico de `catalog-contracts`;
- adapters de fonte somente coletam/normalizam candidatos e nunca vazam tipos próprios para a UI,
  ranking, backlog, votos ou ciclos;
- `external_game_ids` relaciona o UUID interno a `provider`, `external_id` e URL, com unicidade por
  provedor; o `igdb_id` atual vira compatibilidade legada nullable e depois pode ser removido;
- capas e demais mídias são referenciadas por um manifesto nosso com origem, licença e fallback;
- segredos, limites, erros e indisponibilidade da IGDB ficam confinados ao adapter transitório.

Transição sem quebra de dados:

1. **Encapsular:** inventariar todas as chamadas, campos, URLs de imagem e IDs da IGDB; impedir novas
   dependências e encaminhar o uso atual pelo `CatalogClient`.
2. **Mapear:** atribuir/preservar UUIDs internos, popular aliases externos e resolver duplicidades sem
   alterar as FKs dos dados pessoais ou dos clubes.
3. **Comparar:** executar o catálogo próprio em shadow mode, registrando diferenças de identidade,
   campos, cobertura, busca e mídia sem mudar o que o usuário recebe.
4. **Inverter:** tornar o catálogo próprio primário. Um fallback temporário para a IGDB só pode existir
   atrás de feature flag/kill switch, com telemetria e sem criar nova dependência persistente.
5. **Desligar:** remover o fallback, credenciais e requests de runtime. Preservar IDs externos apenas
   para deduplicação, proveniência ou reconciliação autorizada.

Critérios para considerar a IGDB substituída:

- nenhuma rota, tela, job crítico ou deploy exige credencial ou disponibilidade da IGDB;
- nenhuma tabela de produto usa `igdb_id` como identidade de domínio;
- jogos históricos continuam ligados corretamente a votos, ciclos, backlogs, notas e progresso;
- busca, detalhes e mídia possuem cobertura/qualidade mínima aprovada no piloto e no shadow mode;
- teste automatizado falha se código de runtime tentar acessar a IGDB depois do desligamento;
- telemetria confirma zero requests à IGDB durante a janela de observação definida para o lançamento.

### 8.2 Gerador local do catálogo — intenção confirmada

O catálogo será alimentado por outro aplicativo/processo dentro do mesmo produto, executado
localmente na máquina do responsável pelo projeto:

- usar o **Codex CLI autenticado localmente na conta/plano do responsável**, e não uma API key paga;
- operar como sessões/prompts locais automatizados, equivalentes a pesquisas iniciadas manualmente;
- configuração inicial única e auditável: `gpt-5.6-luna`, effort `high`, tanto para pesquisa quanto
  para revisão adversarial; modelo e effort continuam configuráveis sem alterar o pipeline;
- respeitar as janelas e limites semanais do plano e pausar a fila com backpressure quando necessário;
- não prometer geração instantânea se a máquina estiver desligada, sem conexão ou sem limite disponível;
- não expor o CLI diretamente à internet nem transformar texto livre do usuário em prompt/comando;
- receber somente um ID canônico pertencente à lista permitida e um pacote de fontes/regras controlado;
- nunca possuir acesso amplo de escrita ao catálogo publicado ou ao restante do banco de produção.

O custo por token da API OpenAI não se aplica a este desenho inicial. Os custos diretos são o plano
Pro já contratado, máquina/energia, provedores de dados que venham a ser pagos, banco, object storage
e eventual revisão humana. Deve existir uma abstração do executor para permitir trocar o CLI por outro
mecanismo no futuro sem reescrever o pipeline.

Estados mínimos dos jobs:

- `queued`, `researching`, `candidate_ready`, `reviewing`, `manual_review`, `published`,
  `retryable_failure` e `rejected`;
- um job ativo por jogo e tipo de tarefa; buscas repetidas apenas aumentam demanda/prioridade;
- retry com backoff, limite de tentativas e registro do erro;
- heartbeat/lease para recuperar jobs abandonados quando o worker local for interrompido.

Fluxo obrigatório:

```text
índice permitido -> fila -> coleta de evidências -> candidato -> validações determinísticas
-> revisão independente -> revisão humana quando necessária -> publicação versionada
```

O agente grava somente evidências, candidatos e pareceres. Uma rotina separada, restrita e auditável
publica registros aprovados. Cada campo relevante registra fonte, URL, data de coleta, base de uso,
confiança, divergências e versão do prompt/agente.

### 8.2.1 Piloto rico, mídia independente e dashboard

**Direção atualizada:** priorizar criação e manutenção programáticas. O usuário não quer LLM
permanente: no máximo revisão/refino na adição, e dispensável se coletores determinísticos bastarem.
Separar índice amplo Y (identidades conhecidas) e subconjunto completo X; consulta de Y pode disparar
enriquecimento programático deduplicado. Atualizar fatos importados por campo/proveniência sem
sobrescrever correções humanas ou texto editorial; ausência de dado não significa `false`.
Jogos pré-lançamento podem atualizar também descrição por fonte programática apropriada. Manutenção
não deve chamar o executor LLM. Isso é direção aprovada, não funcionalidade já integralmente entregue.

Teste local em dez jogos, sem LLM e sem publicação, registrado em
[experimento de mídia](docs/catalog-media-experiment.md): Celeste forneceu capa e seis screenshots
Full HD com licença aberta verificável; outros jogos ainda têm lacunas de seleção, cobertura ou
direitos. Reprodução dos trailers no aplicativo permanece pendente. Não extrapolar para 95% de
automação nem liberar os outros 90 com base somente neste resultado. Prévias privadas limitadas
foram baixadas para inspeção neste experimento; isso não autoriza ingestão/publicação das pendentes.

Novo piloto cover-only de 08/09/2026, também sem LLM e sem publicação: encontrou **1 capa e 8
logos/wordmarks em 10 jogos** pelo Wikidata/Wikimedia Commons. Celeste recebeu capa; Hades,
Minecraft, Half-Life 2, Elden Ring, Ocarina of Time, Persona 5, NieR: Automata e Balatro receberam
fallback de marca. A camada secundária resolveu Baldur's Gate 3 com a capa padronizada da Steam por
seu ID P1733 verificado no Wikidata, completando 10/10; esse candidato permanece `unresolved` e não
pode ser publicado automaticamente. A seleção Commons exige que
título/descrição do arquivo corresponda ao jogo, aceita SVG com preview rasterizado e encerra cedo
quando P18/P154 já basta. Isso demonstra boa cobertura de identidade visual, não de capas.

Antes de enriquecer os outros 90 jogos, executar um coorte fixo de dez: **Hades, Celeste, Minecraft,
Half-Life 2, Baldur's Gate 3, Elden Ring, The Legend of Zelda: Ocarina of Time, Persona 5 Royal,
NieR: Automata e Balatro**. A primeira ficha real funciona como canário; os nove restantes só devem
ser processados após inspeção do formato, proveniência e qualidade na dashboard.

Dados duráveis desejados, mesmo sem uso imediato na UI social:

- nomes/localizações, tipo e relações entre edições, DLCs, remakes, remasters e coleções;
- lançamentos por plataforma/região, empresas e papéis, gêneros, temas, modos, perspectiva e
  quantidade/modo de jogadores;
- classificações etárias, idiomas, acessibilidade, crossplay/cross-save, requisitos, sites e lojas;
- descrição editorial original em pt-BR e estimativas de duração por estilo, sempre com fonte/data;
- uma imagem representativa: capa oficial; se ela não existir ou não for localizada, arte oficial
  com nome/logo do jogo; em último caso, logo/wordmark isolado; sem nenhum candidato adequado, a UI
  usa placeholder tipográfico. A galeria adiada nos pilotos foi retomada em 04/10, com meta de cinco
  imagens distintas, sem completar a quantidade com duplicatas ou outra edição; um trailer oficial
  embeddable, depois lançamento/gameplay oficial;
  sem vídeo verificável, a UI futura usa uma imagem já aprovada como fallback.

Não guardar reviews, notas editoriais, preços, contagem atual de jogadores, notícias ou outros dados
perecíveis como verdade canônica. Rating agregado também fica vazio neste piloto.

Mídia segue uma quarentena: o agente só propõe URLs. Cada candidato registra origem independente,
base dessa independência, titular/licença, URL dos direitos, atribuição, dimensões e estado. Nada entra
nos campos públicos, é baixado ou enviado à cloud antes de revisão humana e ingestão com hash. Não é
possível garantir pixels diferentes quando a mesma arte oficial existe legalmente em outra fonte; a
garantia objetiva é não descobrir nem copiar via IGDB/RAWG e manter proveniência própria verificável.
Vídeo é apenas ID/URL para embed oficial, nunca arquivo re-hospedado.

Compressão/redimensionamento da imagem representativa são permitidos quando necessários, preservando qualidade visual,
proporção e condições da licença. Medir bytes antes/depois; não ampliar imagens pequenas nem remover
marcas obrigatórias. Isso reduz armazenamento/tráfego, mas não concede direitos de uso. Atualização
Os testes antigos de galeria permanecem como histórico; a retomada atual e seu estado de implantação
estão registrados na atualização de 04/10 acima.

**Fonte de mídia prioritária decidida pelo usuário:** Wikimedia Commons. Quando houver material
suficiente do jogo e licença aplicável, usar essa origem, sem procurar alternativas desnecessárias.
Se faltar material, o usuário autoriza investigar outras fontes, inclusive as sem proibição explícita;
essa preferência de descoberta não deve ser registrada como licença expressa concedida pelo titular.
Manter estados separados para licença aberta reportada, direitos não esclarecidos e publicação.
Fontes oficiais em bulk só valem quando houver estrutura/API/coletores viáveis; não pressupor um
scraper universal para sites individuais. Coletores devem respeitar limites de requisição, salvar
checkpoint e distinguir cobertura insuficiente de erro/limitação da fonte.

Fontes iniciais: Wikidata, Wikipedia em inglês/português, Wikimedia Commons por arquivo, Openverse,
sites oficiais previamente aprovados e YouTube para embeds oficiais. Openverse agrega obras abertas,
mas seus próprios avisos exigem conferir a licença na origem. Sites oficiais e presskits ajudam a
descobrir material legítimo, porém não implicam licença de redistribuição: sem termos específicos, a
mídia continua `needs_permission`. Games Press pode ser usado como descoberta condicional, respeitando
os termos de cada material. Flickr foi avaliado, mas não habilitado no piloto porque exige API key e
não acrescenta garantia além da conferência individual de licença. Novos hosts só entram por política
explícita; IGDB/RAWG e seus CDNs permanecem bloqueados.

Para elevar a proporção de capas, a próxima camada programática deve partir de IDs externos
verificados no Wikidata e usar adaptadores específicos de lojas/fontes oficiais. Ela só roda quando
Commons não fornece capa; correspondência por título solto não é suficiente. Termos e proveniência
de cada adaptador continuam registrados separadamente.

O **Catalog Studio** interno precisa mostrar catálogo, fila, prioridades, coortes, cobertura, erros,
revisões humanas, fontes, execuções por dia, entradas no backlog, modelo, effort, versão do prompt/CLI,
tokens quando informados e duração. Deve permitir adicionar identidade, priorizar/enfileirar, pausar ou
retomar workers, inspecionar imagem representativa e vídeo diretamente, ler a ficha em formato editorial sem
depender de JSON, editar um novo candidato no modo avançado e aprovar/rejeitar. Alteração manual cria versão
de candidato auditável; não sobrescreve silenciosamente o publicado. A interface é loopback/local por
default, usa papéis separados e precisa de autenticação/proxy robustos antes de qualquer exposição.

### 8.3 Índice permitido e geração sob demanda

Separar:

- `catalog_index`: lista ampla de jogos canônicos conhecidos, ainda que sem ficha completa;
- `published_games`: jogos revisados e disponíveis no aplicativo.

Prioridade combina demanda real no produto, popularidade, lançamento recente/futuro, cobertura
incompleta, defasagem e prioridade manual. Popularidade/nota de um provedor não deve virar uma verdade
única sem fonte, data, plataforma e quantidade de avaliações.

Quando o usuário pesquisa:

1. consultar `published_games`;
2. se ausente, resolver apenas contra `catalog_index`;
3. se existir no índice, criar/promover um job idempotente e mostrar “catalogando”;
4. se estiver fora do índice, criar no máximo uma sugestão rate-limited para moderação, sem executar IA;
5. nunca navegar para uma URL fornecida pelo usuário nem passar texto público diretamente ao shell.

Pode existir publicação progressiva: ficha básica licenciada primeiro e enriquecimento/revisão depois.

### 8.4 Projeto separado e monorepo

O gerador possui dependências, permissões, ciclo de execução e risco operacional diferentes do app web.
Faz sentido tratá-lo como aplicativo separado dentro de um **monorepo**, preservando um único histórico,
contratos compartilhados e mudanças atômicas.

Estrutura-alvo indicativa, mantendo npm workspaces para não trocar o gerenciador sem necessidade:

```text
apps/
  web/                 # aplicação atual
  catalog-worker/      # worker local/Codex CLI, sem endpoint público
  catalog-studio/      # dashboard interna de operação e revisão
packages/
  catalog-contracts/   # schemas, tipos, estados e eventos compartilhados
  catalog-core/        # identidade, merge, prioridade e validações puras
  catalog-sources/     # políticas de fontes autorizadas e hosts explicitamente bloqueados
infra/
  app-db/              # migrations do produto social
  catalog-db/          # migrations e operações do catálogo
```

A conversão para workspaces foi executada como mudança isolada, preservando deploy da Vercel,
scripts, paths, Harbor, CI e histórico de migrations.

### 8.5 Armazenamento: banco consultável e arquivos

“Supabase ou S3” não são substitutos diretos:

- **PostgreSQL:** identidades, aliases, lançamentos, relações, fontes, direitos, jobs, candidatos,
  versões publicadas e manifestos de mídia; é a fonte consultável e transacional.
- **Object storage S3-compatible:** capas/screenshots cuja licença permita armazenamento, artefatos
  temporários, exports, dumps e backups; arquivos nunca devem virar base64/bytea no Postgres.
- **Vídeos:** armazenar apenas IDs/URLs e usar embed oficial; não baixar/re-hospedar vídeos do YouTube.

Direção recomendada:

1. Um projeto **Supabase/Postgres separado para o catálogo**, preferencialmente na mesma região do app,
   reduz o risco de imports/agentes afetarem dados de clubes e permite escalar/migrar independentemente.
2. **Cloudflare R2 Standard** para mídia pública e artefatos privados, em buckets separados. É
   S3-compatible, custa US$ 0,015/GB-mês, inclui 10 GB e não cobra egress para a internet.
3. Backups lógicos do Postgres e snapshots portáveis em um bucket/conta separado; Backblaze B2 é uma
   opção econômica para backup/arquivo, não uma dependência obrigatória inicial.
4. Supabase Storage é aceitável para começar se a simplicidade operacional valer mais: Pro inclui
   100 GB, cobra cerca de US$ 0,0213/GB adicional e oferece endpoint S3-compatible. Para mídia pública
   em escala, R2 evita a cobrança de egress após a franquia do Supabase.

O worker não deve acumular grandes batches na máquina. Usar diretório temporário com teto configurado,
fazer upload por jogo ou microbatch, verificar hash/tamanho no destino e somente então remover a cópia
local. Falha de upload mantém o job recuperável e nunca marca o artefato como persistido.

Portabilidade obrigatória:

- PostgreSQL comum, migrations SQL e extensões amplamente disponíveis;
- IDs UUID próprios e tabela de IDs externos; nenhum ID de provedor é chave de domínio;
- `pg_dump`/restore testado e exports periódicos em JSONL/Parquet comprimido;
- object keys estáveis, manifestos com SHA-256, tamanho, MIME, origem, direitos e status de remoção;
- acesso a arquivos por interface S3 e configuração de endpoint, sem SDK exclusivo do provedor;
- índice de busca derivado/reconstruível; Postgres continua sendo a fonte de verdade.

Postgres com índices B-tree, GIN/full-text e trigram é suficiente para o catálogo inicial e centenas de
milhares de jogos. Meilisearch/Typesense/serviço dedicado só deve entrar se métricas mostrarem que
autocomplete/fuzzy search não atende; esse índice nunca será a única cópia dos dados.

### 8.6 Estimativa de escala e custo de infraestrutura

Estimativas de capacidade, não compromissos: dependem de quantidade/resolução de mídia e número de
fontes/evidências preservadas.

| Catálogo      | Metadados + índices Postgres | Uma capa de 300–600 KB | Cinco screenshots de 500 KB–1 MB |
| ------------- | ---------------------------: | ---------------------: | -------------------------------: |
| 10 mil jogos  |                   0,5–1,5 GB |                 3–6 GB |                         25–50 GB |
| 100 mil jogos |                      5–15 GB |               30–60 GB |                       250–500 GB |
| 500 mil jogos |                     25–75 GB |             150–300 GB |                      1,25–2,5 TB |

Conclusão: metadados não são o desafio de espaço; mídias e tráfego dominam o custo. Cinco imagens por
jogo continuam como meta de completude, mas os bytes podem ser adquiridos progressivamente, priorizando
jogos demandados. Nunca reduzir direitos/licença para preencher a meta nem acumular o lote localmente.

Preços publicados em 2026-08-15, antes de impostos/câmbio:

| Serviço                       | Preço relevante                                                                                                                                                          | Leitura prática                                                                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase Pro                  | US$ 25/mês; 8 GB de disco por projeto, depois US$ 0,125/GB; 100 GB de arquivos, depois ~US$ 0,0213/GB; 250 GB de egress e 250 GB cached, depois US$ 0,09/US$ 0,03 por GB | Se a organização já estiver Pro, um segundo projeto Micro adiciona aproximadamente US$ 10/mês; 50 GB de Postgres adicionariam cerca de US$ 5,25 além dos 8 GB. |
| Cloudflare R2 Standard        | US$ 0,015/GB-mês; 10 GB, 1 milhão de writes e 10 milhões de reads incluídos; egress gratuito                                                                             | Aproximadamente US$ 7,35/mês para 500 GB ou US$ 14,85 para 1 TB, antes de operações excedentes. Recomendado para mídia pública.                                |
| Backblaze B2                  | US$ 0,00695/GB-mês após 10 GB; egress gratuito até 3x a média armazenada                                                                                                 | Aproximadamente US$ 6,88/mês para 1 TB. Bom para backup/arquivo; avaliar CDN/latência antes de usar como origem pública.                                       |
| DigitalOcean Spaces           | US$ 5/mês com 250 GiB e 1 TiB de saída; depois US$ 0,02/GiB armazenado e US$ 0,01/GiB transferido                                                                        | Alternativa simples e S3-compatible: cerca de US$ 20/mês para 1 TiB armazenado, com 1 TiB de saída incluída.                                                   |
| Neon Launch                   | US$ 0,106/CU-h e US$ 0,35/GB-mês                                                                                                                                         | Bom para carga intermitente/scale-to-zero, mas armazenamento relacional custa mais e o catálogo público tende a ser consultado continuamente.                  |
| DigitalOcean Managed Postgres | a partir de ~US$ 15,15/mês com 1 GiB RAM e 10 GiB; storage cresce em blocos e planos maiores                                                                             | PostgreSQL portável, mas o projeto Supabase separado tende a integrar melhor e custar menos incrementalmente.                                                  |

Fontes de preço/portabilidade:

- Supabase: <https://supabase.com/pricing>,
  <https://supabase.com/docs/guides/platform/billing-on-supabase> e
  <https://supabase.com/docs/guides/storage/s3/compatibility>
- Cloudflare R2: <https://developers.cloudflare.com/r2/pricing/> e
  <https://developers.cloudflare.com/r2/get-started/s3/>
- Backblaze B2: <https://www.backblaze.com/cloud-storage/pricing>
- DigitalOcean: <https://www.digitalocean.com/pricing/spaces-object-storage> e
  <https://www.digitalocean.com/pricing/managed-databases>
- Neon: <https://neon.com/pricing>

Comparação econômica: a arquitetura-alvo é **catálogo/curadoria próprios + Postgres + object storage
S3-compatible**, sem custo ou acordo da IGDB no modelo operacional. A IGDB reduz lacunas apenas durante
a transição atual e não entra na conta de viabilidade de longo prazo. RAWG Business (US$ 149/mês) ou
MobyGames Bronze (US$ 99,99/mês) ainda exigiriam banco/cache/mídia e custariam mais que a infraestrutura
inicial estimada. O maior custo do catálogo próprio será engenharia, direitos e curadoria, não manter
dezenas de GB de metadados online.

</details>

<details><summary>9. Migração segura da produção</summary>

- Não resetar, truncar, recriar ou reseedar o banco de produção.
- O histórico remoto reconhece atualmente apenas a migration `20260801150000`; os scripts SQL
  soltos precisam ser reconciliados com o schema real antes de qualquer alteração.
- Criar ambiente de staging separado com dados sintéticos.
- Fazer backup/estabelecer recuperação antes de migrations de risco.
- Criar o clube legado “Clube do Jogo” e memberships para todos os usuários atuais.
- Converter admins globais atuais em owner/admin somente desse clube legado.
- Fazer mudanças aditivas, backfill verificável e constraints inicialmente `NOT VALID` quando útil.
- Como ciclos usam mês como PK e várias FKs dependem disso, preferir tabela nova com UUID ou migração
  em etapas; não trocar a PK diretamente sem mapear todas as referências.
- Manter compatibilidade temporária ou forçar atualização segura dos clientes PWA antes de remover
  estruturas antigas.
- Validar contagens, memberships, votos, comentários, snapshots, recompensas e anotações depois de
  cada etapa.
- Remover estruturas antigas somente em migration posterior e após janela de observação.

</details>

<details><summary>10. Operação, privacidade e marketing</summary>

- Site público com proposta clara, screenshots reais, criação de clube, pricing, FAQ e suporte.
- Funil mínimo: visita → conta → clube criado/aceito → convite → primeiro voto → primeiro ciclo → compra.
- Analytics não deve capturar texto de comentários/anotações nem outros conteúdos privados.
- Implementar logs estruturados, error tracking, métricas, alertas e health checks.
- Fila/outbox para push e tarefas assíncronas; envio restrito aos membros e preferências do clube.
- Paginação e índices iniciados por `club_id` para listas e timelines.
- Corrigir cache do service worker para não servir estado antigo após logout/troca de usuário/clube.
- Adicionar CSP, HSTS, Referrer-Policy, Permissions-Policy e demais headers adequados.
- Corrigir vulnerabilidades de dependências; a auditoria atual reporta vulnerabilidade alta transitiva
  em `nanoid` via PostCSS/Tailwind.
- Criar política de privacidade, termos de uso, termos de compra/reembolso, diretrizes da comunidade,
  canal LGPD e processo de incidente.
- Definir idade mínima/política para menores antes de marketing aberto.
- Implementar remover, banir, denunciar, bloquear, revogar convite e trilha de auditoria.
- Resolver autorização comercial do catálogo e propriedade intelectual dos temas antes de cobrar.
- Monitorar tamanho/fila/idade dos jobs do catálogo, taxa de sucesso, custo de storage/egress,
  espaço temporário local, divergências por fonte e tempo até publicação.
- Definir retenção e remoção de evidências/mídias, processo de takedown e revalidação de fontes.

</details>

<details><summary>11. Testes de aceitação obrigatórios</summary>

### Multi-clube e dados

- [x] Usuário cria dois clubes e alterna sem recarregar dados do clube anterior.
- [ ] Link direto abre o clube correto ou solicita acesso sem vazar conteúdo.
- [ ] Usuário de A não lê votos, membros, comentários, ciclos ou configurações de B.
- [ ] Usuário membro de A e B vê somente o contexto selecionado.
- [ ] Remoção de membership revoga leitura, realtime, push e ações imediatamente.
- [x] Admin de A não executa RPC administrativa em B.
- [x] Owner não pode deixar clube órfão sem transferir propriedade ou excluir conscientemente.

### Backlog pessoal

- [x] Backlog é idêntico ao alternar entre clubes.
- [ ] Adicionar ao backlog em qualquer tela aparece em “Meus Jogos” global.
- [ ] Votar/indicar não altera backlog automaticamente.
- [ ] Fonte “Amigos” não consulta usuários de fora do clube atual.
- [ ] Preferências de visibilidade pessoal são respeitadas.

### Limites e premium

- [x] Duas entradas simultâneas não ultrapassam o limite gratuito/premium.
- [x] Duas indicações simultâneas não ultrapassam 3/10.
- [ ] Admin não configura valor acima do entitlement vigente.
- [ ] Compra premium duplicada por retry de webhook é aplicada uma única vez.
- [ ] Compra adicional estende a data corretamente.
- [ ] Vencimento não apaga dados nem expulsa membros.
- [ ] Estado excedente após vencimento segue a regra de tolerância ainda a definir.

### Temas

- [x] Compra de R$ 3 concede licença ao clube correto apenas após webhook (SQL e HTTP assinado locais; provedor real ainda pendente).
- [x] Tema permanece após saída do comprador.
- [ ] Admin ativa tema; membro pode desativá-lo localmente.
- [ ] Reembolso/chargeback revoga licença conforme política.
- [ ] IDs antigos migram sem perder tema/recompensa existente.
- [ ] Não restam nomes, símbolos, arquivos ou artes explícitas das franquias removidas.
- [ ] Contraste, foco, movimento reduzido e legibilidade são validados em todos os temas.

### Autenticação e convites

- [ ] Confirmação, recuperação e OAuth nunca redirecionam produção para localhost.
- [ ] Convite sobrevive a login, cadastro e confirmação de e-mail.
- [ ] Token expirado/revogado/usado não concede membership.
- [ ] Aceitação concorrente respeita limite de membros.
- [ ] CAPTCHA, rate limits e mensagens de erro funcionam sem revelar informação sensível.
- [ ] Exclusão/exportação de conta preserva obrigações legais e remove/anônimiza o que for aplicável.

### Catálogo, worker e armazenamento

- [ ] Nenhuma feature nova consome tipos, IDs ou endpoints da IGDB fora do adapter transitório.
- [ ] O mesmo contrato de catálogo funciona com adapter fake/local, catálogo próprio e IGDB transitória.
- [ ] Migração de um jogo identificado pela IGDB para UUID interno preserva votos, ciclos, backlog,
      notas, favoritos e progresso sem duplicação.
- [ ] Shadow mode compara identidade, cobertura, busca e mídia sem alterar a resposta do usuário.
- [ ] Depois do cutover, teste de rede bloqueia/falha diante de qualquer request de runtime à IGDB.
- [x] O app sobe e executa os fluxos críticos sem variável, credencial ou disponibilidade da IGDB.
- [ ] Usuário não consegue executar pesquisa/agente para texto ou URL fora do `catalog_index`.
- [ ] Buscas concorrentes pelo mesmo jogo geram um job e apenas aumentam sua prioridade/demanda.
- [ ] Interrupção do worker libera o lease e o job volta à fila sem duplicar publicação (SIGTERM/retry verificados; crash abrupto/publicação concorrente ainda pendentes).
- [ ] Agente só grava evidências/candidatos; não altera `published_games`, clubes ou dados pessoais.
- [ ] Revisão independente detecta conflito de identidade, lançamento, plataforma e fonte.
- [ ] Campo publicado mantém proveniência, confiança, prompt/modelo e versão anterior auditáveis.
- [ ] Registro fora do limiar vai para revisão humana e nunca é aprovado silenciosamente.
- [ ] Mídia sem base de uso registrada não é armazenada nem publicada.
- [x] Upload só apaga o temporário local após confirmar tamanho/hash do objeto remoto.
- [ ] Teto de disco local pausa coleta antes de esgotar a máquina.
- [ ] Falha de R2/S3 ou Postgres preserva job/artefato e permite retry idempotente.
- [x] `pg_dump` e export JSONL/Parquet restauram o catálogo em Postgres limpo (JSONL gzip; Parquet não adotado).
- [ ] Cópia de objetos por cliente S3-compatible preserva manifestos e hashes.
- [ ] Busca por título, alias, external ID e lançamento atende a meta de latência sob carga.
- [ ] Remoção/takedown invalida CDN/cache e mantém trilha de auditoria sem exibir o arquivo.

### Produção e regressão

- [ ] Lint, typecheck e build passam em CI.
- [x] Testes cobrem ranking/entitlements por unidade e ciclos/datas/timezones por integração SQL.
- [ ] Testes de integração cobrem a matriz completa de RLS.
- [ ] E2E cobre onboarding, convite, switcher, compra, reembolso e expiração.
- [ ] Testes de carga cobrem 50 membros ativos e muitos clubes independentes.
- [ ] Migração é testada sobre cópia/snapshot representativo sem perda de contagens.
- [ ] PWA é testada em atualização, offline, logout e troca de conta.

</details>

<details><summary>12. Plano de implementação por marcos</summary>

O catálogo e o produto social podem avançar em paralelo depois da fundação do monorepo. Alterações no
banco de produção continuam sequenciais, incrementais e com um responsável de integração. Cada marco
só termina quando seu critério de saída possui evidência em código, teste, migration, log ou documento
de decisão; “implementado” sem verificação não encerra o marco.

```text
M0 -> M1 -> M2 -> M3 -> M4 -> M7
       \-> M5 -> M6 ------/  \-> M8 -> M9 -> M10
```

| Marco                                     | Entregas                                                                                                                                                                             | Critério de saída                                                                                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **M0 — decisões e baseline**              | Resolver as pendências que alteram schema/contrato; inventariar uso da IGDB, schema remoto, migrations, dados e fluxos atuais; criar staging e recuperação verificável.              | Decisões registradas, inventário completo, backup restaurado em ambiente seguro e nenhuma migration destrutiva pendente.                                           |
| **M1 — monorepo e contratos**             | Converter para npm workspaces em mudança isolada; preservar deploy, Harbor e CI; criar `catalog-contracts`, `catalog-core`, `catalog-sources` e `CatalogClient`.                     | App atual mantém comportamento e build; chamadas da IGDB estão localizadas atrás do adapter; testes de contrato rodam com adapter fake.                            |
| **M2 — infraestrutura do catálogo**       | Schema próprio em Postgres separado, UUIDs, aliases externos, índice permitido, jobs, evidências, candidatos, versões, manifestos, RLS/permissões e storage S3-compatible de piloto. | Migration aditiva revisada, restore testado, worker sem acesso aos dados sociais/pessoais e publicação restrita a rotina auditável.                                |
| **M3 — piloto de 100 jogos**              | Executar amostra representativa com o Codex CLI local, fontes autorizadas, revisão adversarial e microbatches; medir qualidade, cobertura, licenças, custo, disco e tempo.           | Limiares mensuráveis aprovados; erros e divergências catalogados; nenhuma mídia sem direito registrado; capacidade/custo real atualiza a estimativa.               |
| **M4 — substituição em shadow mode**      | Mapear catálogo legado para UUIDs, deduplicar, comparar busca/detalhes/mídia do catálogo próprio contra a experiência atual e corrigir lacunas.                                      | FKs históricas preservadas, critérios da seção 8.1 atendidos no shadow mode e rollback/kill switch testados.                                                       |
| **M5 — fundação multi-clube**             | Criar clubes, memberships, papéis, convites, settings, ciclos UUID e entidades escopadas; migrar o clube atual por etapas e refazer RLS.                                             | Matriz de autorização passa; contagens pré/pós-migração conferem; nenhum dado de um clube vaza para outro; rollback/recuperação documentado.                       |
| **M6 — produto, conta e contexto**        | Rotas por clube, switcher, onboarding, header/app bar, convites através do auth, backlog pessoal global, configurações, moderação, caches por `clubId` e correções da PWA.           | E2E cobre dois clubes e dois usuários, convite completo, troca sem estado residual e backlog idêntico fora/dentro de qualquer clube.                               |
| **M7 — cutover do catálogo próprio**      | Tornar catálogo próprio primário, ativar geração sob demanda restrita, observar fallback e então desligar IGDB, segredos e requests.                                                 | Zero requests na janela definida, app opera sem IGDB, cobertura/SLO aprovados, restore e cópia S3 testados. Este marco precede monetização dependente do catálogo. |
| **M8 — segurança, comércio e identidade** | Auth endurecido, headers, rate limits, logs/alertas, LGPD, termos, premium pré-pago, Loja de temas, webhooks idempotentes e remoção de referências a franquias.                      | Revisão de segurança e IP concluída; matriz de entitlements/reembolsos passa; temas custam R$ 3 e nenhuma concessão depende da página de sucesso.                  |
| **M9 — beta controlado**                  | Importar/convidar grupos limitados, suporte, analytics sem conteúdo privado, carga, incidentes simulados e acompanhamento de funil/custos.                                           | Sem falhas críticas abertas; SLOs e capacidade sustentados; feedback confirma compreensão entre clube e backlog pessoal.                                           |
| **M10 — marketing aberto**                | Site público, pricing, FAQ, materiais visuais, suporte, monitoramento e processo de lançamento. Ads continuam fora ou em experimento posterior separado.                             | Todas as pendências bloqueadoras decididas, checklist aplicável passando e plano de rollback/incident response exercitado.                                         |

Ordem imediata de trabalho:

1. Fechar M0, especialmente limites/preços, semântica das imagens locais, fontes permitidas e deadline
   de desligamento da IGDB.
2. Executar M1 isoladamente; não misturar a movimentação para monorepo com migrations multi-clube.
3. Abrir M2/M3 e M5 em trilhas paralelas somente após os contratos compartilhados estabilizarem.
4. Não criar recursos cloud pagos antes de validar o piloto, exceto o mínimo reversível necessário
   para medir restore, upload, latência e custo.
5. Não iniciar checkout/marketing aberto antes de M7 e das decisões legais, financeiras e de IP de M8.

</details>

<details><summary>13. Pendências que bloqueiam especificação final</summary>

- [ ] Definir limite gratuito: 8 ou 10 membros.
- [ ] Confirmar que o criador conta no limite.
- [ ] Definir preço e períodos finais do premium.
- [ ] Definir tolerância e comportamento de clubes acima do limite após vencimento.
- [ ] Definir faixa de duração dos ciclos, automação e timezone configurável.
- [ ] Esclarecer armazenamento “local” das imagens de anotações versus sincronização base64 atual.
- [ ] Definir a data/gate de desligamento da IGDB e a janela de telemetria com zero requests exigida
      antes do lançamento comercial; parceria com a IGDB não faz parte do plano.
- [ ] Inventariar exatamente quais registros e mídias atuais vieram da IGDB e definir o que pode ser
      preservado, substituído ou removido na migração conforme os termos aplicáveis.
- [ ] Definir fontes permitidas, precedência, campos obrigatórios e limiares de revisão humana.
- [ ] Confirmar projeto Supabase separado para catálogo e Cloudflare R2 como storage primário após o
      piloto de 100 jogos; não criar/aplicar recursos cloud antes dessa confirmação.
- [ ] Definir quantidade/resolução de capas e screenshots por faixa de demanda e política de retenção.
- [ ] Definir tamanho máximo do scratch local e do microbatch do worker.
- [ ] Definir SLO da geração sob demanda sem prometer resposta imediata quando o worker estiver offline.
- [ ] Escolher processador e confirmar viabilidade financeira de pagamentos de R$ 3.
- [ ] Definir política de reembolso de temas e premium.
- [ ] Definir quem pode convidar: qualquer membro, apenas admins ou configuração por clube.
- [ ] Definir visibilidade padrão da biblioteca pessoal para colegas do clube.

</details>

O produto só está pronto para marketing aberto quando todos os itens desta seção tiverem decisão
explícita e todos os testes aplicáveis da seção anterior estiverem passando.
