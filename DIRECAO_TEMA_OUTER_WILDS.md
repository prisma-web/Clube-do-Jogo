# Direção de produto e arte — tema inspirado em Outer Wilds

Status: direção aprovada para implementação

Última atualização: 28 de agosto de 2026

## 1. Objetivo

Criar para o Clube do Jogo um tema radicalmente transformador, imediatamente reconhecível
pela sensação de Outer Wilds, sem reproduzir literalmente a interface do jogo.

O tema deve transmitir:

- exploração artesanal;
- uma pequena agência espacial construída com recursos improvisados;
- curiosidade e investigação;
- acolhimento de fogueira em contraste com a escala e o perigo do cosmos;
- sinais distantes, registros de bordo e descobertas que se conectam.

O tema não deve virar um HUD espacial genérico, uma coleção de easter eggs ou uma cópia de
logo, símbolos, telas, fontes, música, efeitos sonoros ou assets oficiais.

## 2. Design brief

Designing um tema visual e comportamental para membros de um clube de jogos em um web app
responsivo.

Goal: fazer o app parecer um computador de bordo artesanal usado por uma pequena equipe de
exploradores, sem comprometer clareza, velocidade ou as funções reais do produto.

Tone: curioso, acolhedor, analógico, cósmico, misterioso e humano.

Main risk: transformar a direção em sci-fi azul genérico, usar referências demais ao mesmo
tempo, prejudicar legibilidade com textura e efeitos, ou copiar propriedade intelectual.

Must remember: cada motivo temático deve representar um estado ou uma função real do produto.

Constraints: web mobile/desktop, acessibilidade, movimento reduzido, dados de produção
preservados, desempenho em aparelhos modestos e linguagem visual original.

Research needed: estilo, superfícies reais do produto, comentários, anotações, ciclos,
recompensas, movimento e áudio.

Path: implementação direta a partir deste reference lock, seguida de QA visual comparativo.

## 3. Fundamentos pesquisados

A direção parte de três fundamentos documentados pela própria Mobius:

1. A arte de Outer Wilds passou por influências de pintura plein air e chegou à simplicidade
   gráfica de pôsteres de parques nacionais, formas estilizadas e grandes gradientes.
2. O Ship Log foi pensado como um quadro investigativo visual no qual descobertas apontam
   umas para as outras.
3. Ferramentas como o Signal Scope associam descoberta, som e direção espacial.

Referências:

- Direção artística: https://www.mobiusdigitalgames.com/news/archives/03-2018
- Ship Log e quadro investigativo: https://www.mobiusdigitalgames.com/news/its-a-new-year
- Exploração e ferramentas: https://www.mobiusdigitalgames.com/outer-wilds.html
- Política de fan content: https://www.mobiusdigitalgames.com/fan-content-policy.html

## 4. Conceito central

### Computador de bordo artesanal

A interface deve parecer montada dentro de uma cabana-observatório: madeira escurecida,
metal remendado, papel de campo, instrumentos analógicos e luz de fogueira, tudo cercado por
um sistema solar pequeno, vivo e misterioso.

Frase-guia:

> Um clube de exploradores reunido ao redor de uma fogueira, tentando compreender sinais
> vindos de um universo em movimento.

Distribuição da identidade:

- 70% exploração artesanal e calor humano;
- 20% investigação por conexões;
- 10% mistério cósmico e momentos raros de espetáculo.

## 5. Reference lock

### Direção primária

Computador de bordo artesanal: cosmos escuro, luz quente de fogueira, materiais improvisados,
formas simples de pôster de parque e instrumentação analógica esparsa.

### Preservar obrigatoriamente

- Contraste emocional entre fogueira acolhedora e cosmos ameaçador.
- Materiais low-tech: metal gasto, madeira escurecida, papel e tinta.
- Fundo ilustrado original e dominante, não um gradiente genérico.
- Acento âmbar reservado a ação, seleção e calor.
- Ciano reservado a sinal, atividade nova e descoberta.
- Texto funcional sempre reto, legível e de alto contraste.
- Uma interação memorável: ramificações de comentários como transmissões conectadas.

### Empréstimos secundários permitidos

- Comunicação alienígena apenas na geometria dos conectores da thread.
- Rastreamento de sinais apenas para atividade não lida.
- Órbitas e corpos celestes apenas como atmosfera ou indicação de relação.

### Regras de papel dos tokens

- Âmbar/fogueira: CTA, seleção, foco cerimonial e iluminação; não usar como texto secundário.
- Ciano/sinal: não lidos, foco, descoberta e feedback; não pintar todas as superfícies.
- Lilás pálido: conectores investigativos; não transformar em cor primária do app.
- Verde, azul e demais cores semânticas: continuam responsáveis por concluído, backlog,
  voto, sucesso, aviso e perigo.
- Madeira e papel: materiais de destaque; não fundos repetidos em toda lista ou card.

### Estratégia de mídia

Criar um fundo ilustrado original, preferencialmente bitmap, com:

- composição inspirada em pôsteres de parques nacionais;
- silhuetas de pinheiros e/ou observatório na base;
- céu azul-marinho profundo;
- poucos corpos celestes estilizados;
- grandes gradientes atmosféricos;
- luz âmbar surgindo de baixo;
- versões desktop e mobile com enquadramento próprio.

Não usar screenshot, wallpaper, logo, símbolo, planeta, personagem ou textura oficial.
Se geração de imagem não estiver disponível, produzir uma ilustração SVG original e
deliberada; não substituir o papel visual da ilustração por blobs ou gradientes genéricos.

### Rejeitar

- HUD espacial azul genérico.
- Glassmorphism em todos os cards.
- Violet/indigo como acento dominante.
- Planetas decorativos em todos os componentes.
- Texturas pesadas em listas densas.
- Texto normal curvado, espiralado ou escrito em glifos.
- Cópiar a geometria exata de telas, visor ou alfabeto do jogo.
- Animação constante em todos os elementos.
- Misturar a estética de Echoes of the Eye como segunda direção concorrente.
- Timer obrigatório de 22 minutos.
- Música, melodias ou efeitos sonoros oficiais ou imitativos.

## 6. Sistema visual

### 6.1 Paleta por função

Os valores finais devem ser ajustados por contraste e testados; estes são compromissos de
papel, não uma paleta fechada:

- Canvas espacial: azul-marinho quase preto.
- Superfície principal: carvão azulado.
- Superfície elevada: metal frio ligeiramente mais claro.
- Texto principal: marfim/papel claro.
- Texto secundário: cinza-azulado claro, nunca âmbar apagado.
- Ação primária: laranja de fogueira.
- Sinal e descoberta: ciano luminoso.
- Relação investigativa: lilás pálido e dessaturado.
- Perigo: vermelho queimado, claramente distinto do âmbar de ação.

Distribuição recomendada:

- 70–80% neutros escuros;
- 10–20% tipografia clara;
- no máximo 5–10% de acentos e cores semânticas.

### 6.2 Tipografia

- Títulos curtos podem usar uma display arredondada, irregular e de aspecto pintado à mão.
- Corpo, comentários e dados devem permanecer em Geist, Nunito ou equivalente altamente
  legível.
- Não usar mais de duas famílias.
- Rótulos técnicos pequenos podem ser caixa alta com tracking positivo.
- Corpo mínimo equivalente a 14–16 px, conforme a superfície.
- Não usar fonte mono ou alienígena no corpo.
- Títulos importantes devem ter quebra equilibrada e não podem terminar com palavra órfã.

### 6.3 Materiais e superfícies

Artesanal deve ser comunicado principalmente por paleta, luz, sombra, bordas e enquadramento.

- Estrutura geral: placa escura de instrumento.
- Madeira: navegação, diário e momentos cerimoniais.
- Papel: anotações, rótulos e pequenos registros.
- Metal: molduras de capas, diálogos e controles.
- Parafusos, fita, riscos e remendos: raros e intencionais.
- Cards densos: fundo limpo e opaco, sem textura que dispute com conteúdo.
- Raios de borda: moderados e levemente assimétricos, sem transformar tudo em formas
  orgânicas.

### 6.4 Iconografia

- Manter Lucide onde ele já comunica bem.
- Customizar somente marcos importantes: fogueira, órbita, transmissão, registro e sonda.
- Ícones customizados devem ser originais e não reproduzir silhuetas oficiais.
- Estados não podem depender apenas de cor; combinar ícone, forma, posição ou texto.

### 6.5 Fundo e atmosfera

- Ilustração original com foco na metade inferior e respiro atrás do conteúdo.
- Estrelas esparsas; evitar campo ruidoso.
- Até três órbitas ou corpos celestes visíveis.
- Movimento de fundo muito lento e de baixa amplitude.
- A luz âmbar deve parecer vir de fora da tela, não ser uma mancha central aleatória.
- O conteúdo deve continuar legível mesmo quando a ilustração não carregar.

### 6.6 Movimento

Movimento deve servir a feedback, continuidade ou hierarquia.

- Hover e press: 90–150 ms.
- Mudanças de estado: 160–240 ms.
- Modais e transições grandes: 240–360 ms.
- Pulso de sinal: raro, dispara somente com estado novo.
- Órbitas atmosféricas: lentas e discretas.
- Nada deve piscar em frequência perigosa.
- `prefers-reduced-motion` e a configuração já existente devem remover órbitas, partículas,
  pulsos e grandes transformações, preservando no máximo fades curtos.

## 7. Transformação das superfícies reais

### 7.1 Shell e navegação

- O shell funciona como frame geral do computador de bordo.
- Header/sidebar/bottom nav usam metal escuro e iluminação localizada.
- Madeira pode aparecer em uma faixa ou apoio, não como textura em toda a navegação.
- Item ativo recebe pequeno lock de sinal e luz âmbar/ciano de função clara.
- A navegação deve continuar instantaneamente reconhecível e com alvos de toque adequados.
- O símbolo do app deve virar um patch original de expedição, sem reproduzir logo oficial.

### 7.2 Jogo do mês

- A capa é o alvo da expedição atual.
- Uma órbita fina ou retícula abstrata pode enquadrá-la.
- Luz quente concentra atenção no título e no CTA.
- O hero pode ser mais expressivo que as listas, mas não deve comprometer contraste.
- O mês continua explícito; metáforas não substituem datas ou estados reais.

### 7.3 Ranking e votação

- Tratar como manifesto da tripulação ou carta estelar.
- Votos podem aparecer como intensidade de sinal ou pequenas marcações luminosas.
- Não transformar cada jogo em um planeta nem abandonar a hierarquia atual.
- Top 3 podem usar patches de expedição originais em vez de medalhas literais.
- Cores semânticas de voto, concluído e backlog permanecem estáveis.

### 7.4 Biblioteca, descoberta e cards de jogo

- Tratar como arquivo de expedições.
- Capas continuam protagonistas.
- Estados parecem carimbos de campo ou etiquetas técnicas.
- Listas mantêm superfície opaca, contraste e scrolling leve.
- Evitar estante ilustrada literal; ela prejudicaria densidade e responsividade.

### 7.5 Detalhe do jogo

- Tratar como dossiê de exploração.
- A capa e a mídia entram em moldura de instrumento/registro.
- Metadados parecem etiquetas de equipamento, sem renomear informação de forma confusa.
- Papel e metal podem ser mais presentes porque esta é uma tela de leitura pausada.

### 7.6 Anotações privadas

Este é um dos encaixes mais fortes.

- O painel vira diário de bordo pessoal.
- Imagens anexadas parecem registros de uma sonda, com moldura original e metadados visuais
  discretos.
- A composição mantém legibilidade de chat/diário.
- Caligrafia informal pode aparecer em rótulos curtos, nunca no corpo das anotações.
- O estado vazio convida a registrar teorias, momentos e perguntas.

### 7.7 Ciclos mensais

- Usar “expedição atual” e “registros anteriores” como reforço, sem esconder o termo “ciclo”.
- Não sugerir que um ciclo apaga dados.
- Evitar “reset do loop” como linguagem funcional.
- Histórico deve continuar claramente consultável e imutável.

### 7.8 Recompensas

- Uma escotilha ou compartimento se abre para revelar o item.
- Pode usar luz de fogueira, papel selado e um momento sonoro original.
- É uma superfície transitória e pode ser mais expressiva.
- Ainda deve respeitar movimento reduzido e permitir fechamento imediato.

## 8. Thread como sistema de transmissões

Esta é a interação memorável do tema.

### Estrutura

- Cada comentário raiz é uma fonte de transmissão.
- Respostas saem dele por linhas curvas e irregulares.
- Cada linha termina em um pequeno nó ou roseta abstrata original.
- O texto permanece reto dentro de superfícies simples e legíveis.
- O avatar ancora visualmente o começo da ramificação.

### Interação

- Tocar ou focar um comentário ilumina sua ramificação.
- As demais ramificações podem recuar levemente, mas nunca desaparecer.
- Uma resposta nova envia um pulso único pela conexão.
- Não lidos recebem um indicador ciano com rótulo acessível.
- A hierarquia usa cor, espessura, indentação e posição.
- No mobile, curvas simplificam para uma linha lateral orgânica.
- Para leitor de tela, a ordem DOM e os rótulos de resposta permanecem convencionais.

### Limites

- Não reproduzir o alfabeto Nomai.
- Não curvar o conteúdo textual.
- Não permitir que conectores atravessem ou cubram texto.
- Não fazer animação infinita nas ramificações.
- Não mudar o modelo mental básico de comentário e resposta.

## 9. Áudio

### Sound pack original

Criar sons novos e curtos:

- navegação: encaixe metálico amortecido;
- ação concluída: duas notas sintéticas discretas;
- comentário novo: chirp de rádio suave e original;
- recompensa: combinação original de corda dedilhada e sintetizador;
- ambiente opcional: fogueira, vento e madeira rangendo.

### Regras obrigatórias

- Som desativado por padrão.
- Ativação explícita dentro das configurações.
- Volume separado e opção de silenciar imediatamente.
- Nunca tocar antes de interação do usuário.
- Nenhum som em hover.
- Ambiente separado de efeitos.
- Não usar, recortar ou imitar música, melodia ou efeitos oficiais.
- Sons devem ser raros e corresponder a eventos reais.
- Se áudio original de qualidade não puder ser produzido, entregar primeiro a infraestrutura
  e usar síntese discreta via Web Audio; não baixar sons genéricos duvidosos.

## 10. Features adicionais

| Feature | Descrição | Complexidade | Prioridade |
|---|---|---:|---:|
| Registro atualizado | Toast temático para comentário, reação, anotação ou estado novo. | Baixa | V1 |
| Fotos da sonda | Moldura de registro para imagens das anotações. | Baixa | V1 |
| Thread de transmissões | Conectores, nós, foco e pulso de resposta nova. | Média | V1 |
| Sound pack original | Feedback sonoro opt-in para poucos eventos. | Média | V1 |
| Rastreador de sinais | Atividade não lida mostrada como fontes em visor abstrato. | Média | V2 |
| Conteúdo não traduzido | Blocos de spoiler revelados por ação “Traduzir”. | Média | V2 |
| Mapa de rumores | Nós navegáveis ligando comentários, teorias e imagens. | Alta* | Futuro |
| Modo fogueira | Tela de reunião com jogo, participantes, tópicos e comentários. | Alta* | Futuro |
| Evento de 22 minutos | Easter egg opt-in sem perda ou interrupção de estado. | Alta* | Futuro |
| Música colaborativa | Camadas instrumentais originais por membro ativo. | Ultracomplexa* | Futuro |

\* Ambiciosa. Não faz parte da primeira implementação.

## 11. Escopo recomendado para a primeira implementação

Implementar integralmente:

1. Tema registrado e selecionável.
2. Fundo ilustrado responsivo desktop/mobile.
3. Tokens completos de cor, superfície, tipografia, borda, sombra e movimento.
4. Shell, navegação e marca temática original.
5. Jogo do mês, ranking, cards, biblioteca, detalhe, perfil, diálogos e configurações.
6. Anotações como diário de bordo e imagens como registros.
7. Thread de transmissões responsiva e acessível.
8. Recompensa temática.
9. Toasts/feedbacks com linguagem de registro sem ocultar a ação real.
10. Preferência de efeitos sonoros desativada por padrão, com sound pack original mínimo.
11. Movimento completo e experiência equivalente com movimento reduzido.

Não implementar na mesma entrega:

- mapa de rumores;
- modo fogueira;
- evento de 22 minutos;
- música colaborativa;
- mudanças destrutivas no banco;
- spoiler persistido que exija migration, salvo autorização explícita em outra tarefa.

## 12. Propriedade intelectual e naming

### Versão privada e gratuita

Pode ser tratada como fan theme chamado Outer Wilds, com aviso claro de conteúdo não oficial,
desde que a política da Mobius seja revisada e cumprida.

### Versão publicável ou comercial

Padrão recomendado para este projeto:

- Nome: **Fogueira Cósmica**.
- ID técnico sugerido: `cosmic-campfire`.
- Sem Outer Wilds no texto visível, arquivos, IDs públicos ou marketing.
- Sem logo, alfabeto, símbolos, fontes, personagens, planetas, screenshots, wallpapers,
  música ou sons oficiais.
- Assets inteiramente originais.
- A combinação conceitual — fogueira, exploração artesanal, sinais e investigação — deve
  produzir reconhecimento por atmosfera, não por cópia.

Antes de vender o tema, fazer revisão jurídica/licenciamento. A política de fan content
define “gratuito” de forma restritiva e não deve ser interpretada como licença comercial.

## 13. Decision ledger

| Decisão | Fonte | Regra de papel | Motivo |
|---|---|---|---|
| Computador artesanal como fundação | Brief + arte do jogo | Controla canvas, materiais e densidade | Evita HUD sci-fi genérico |
| Pôster de parque como mídia | Mobius art direction | Controla ilustração e grandes gradientes | Mantém naturalismo estilizado e performance |
| Âmbar de fogueira | Brief | CTA, seleção e cerimônia | Traz calor humano ao cosmos |
| Ciano de sinal | Mecânica de exploração | Não lidos e descoberta | Liga estética a estado real |
| Conectores investigativos | Ship Log | Apenas relações/thread | Produz assinatura reconhecível sem copiar texto |
| Papel e madeira limitados | Craft/accessibility | Apenas destaques | Preserva legibilidade e desempenho |
| Corpo tipográfico neutro | Craft | Conteúdo funcional | Evita sacrificar leitura por tema |
| Som opt-in e original | UX + IP | Eventos reais, nunca hover | Evita intrusão e cópia |
| Espetáculo concentrado | Motion craft | Hero/recompensa, não listas | Mantém hierarquia e reduz fadiga |

## 14. Critérios de qualidade

### Visual

- A primeira tela é reconhecível como esta direção mesmo sem nome ou logo.
- O resultado não parece “tema espacial genérico”.
- Fundo ilustrado tem papel visual real e composição própria para mobile/desktop.
- Âmbar, ciano e lilás mantêm seus papéis; não há deriva de token.
- Madeira/papel não poluem listas densas.
- Todas as superfícies principais receberam tratamento intencional.
- O tema parece da mesma qualidade ou melhor que os temas mais transformadores existentes.

### Produto

- Nenhuma ação ou estado fica menos compreensível.
- Datas, ciclos, ranking, voto, concluído e backlog continuam explícitos.
- Thread permanece uma thread convencional no DOM e para tecnologia assistiva.
- Som é opcional e silencioso por padrão.
- Trocar de tema não deixa estilos, áudio ou efeitos vazando para outros temas.

### Acessibilidade

- WCAG AA: 4.5:1 para texto normal e 3:1 para texto grande/controles.
- Foco visível em todos os controles.
- Estados não dependem somente de cor.
- Alvos de toque adequados em mobile.
- Zoom de 200% continua utilizável.
- Movimento reduzido remove loops e grandes transformações.
- Leitor de tela recebe nomes convencionais e úteis.
- Áudio possui toggle e volume, e nunca é necessário para compreender estado.

### Performance

- Sem vídeo de fundo.
- Imagens responsivas e comprimidas.
- Partículas limitadas e baseadas em transform/opacity.
- Sem animações infinitas em grandes quantidades.
- Sem filtros pesados repetidos em listas longas.
- Scrolling de biblioteca, ranking e comentários permanece fluido em mobile.

### Verificação técnica

- Lint e build passam.
- Nenhuma migration ou mutação de produção é necessária para V1.
- Tema inicializa sem flash de cor incorreta.
- Troca de tema e persistência local funcionam.
- Páginas principais são inspecionadas em desktop e mobile.
- Estados vazios, loading, erro, popup, dialog e recompensa são verificados.
- Console sem erros novos.

## 15. Prompt de implementação para outro LLM

Copie o bloco abaixo em uma nova sessão com acesso ao mesmo repositório.

```text
Você está trabalhando no repositório Clube-do-Jogo.

Implemente, de ponta a ponta, o tema descrito em DIRECAO_TEMA_OUTER_WILDS.md. Não entregue
apenas um plano, mockup ou sugestões: faça as alterações reais no produto, gere os assets
originais necessários, execute o app, verifique visualmente e corrija o resultado antes do
handoff.

OBJETIVO

Criar um tema radicalmente transformador inspirado na sensação de Outer Wilds, com a direção
“computador de bordo artesanal”: cosmos escuro, luz de fogueira, madeira/metal/papel usados
com parcimônia, investigação por conexões e sinais ligados a estados reais do app. Não copie
literalmente a UI, o logo, o alfabeto, assets, fontes, música ou sons do jogo.

PADRÃO DE PROPRIEDADE INTELECTUAL

Implemente por padrão a versão publicável original:
- nome visível: Fogueira Cósmica;
- id técnico: cosmic-campfire;
- assets e sons 100% originais;
- nenhum nome, símbolo, logo, glifo, screenshot, wallpaper, música ou som oficial;
- reconhecimento por atmosfera e composição, não por cópia.

Só use naming literal de Outer Wilds se o proprietário do projeto declarar explicitamente,
nesta tarefa, que a entrega será privada, gratuita e não comercial. Na ausência dessa
declaração, mantenha Fogueira Cósmica.

ANTES DE CODIFICAR

1. Leia AGENTS.md, CLAUDE.md e DIRECAO_TEMA_OUTER_WILDS.md integralmente.
2. O projeto usa uma versão de Next.js com mudanças incompatíveis com conhecimento antigo.
   Antes de escrever código, leia em node_modules/next/dist/docs/ os guias relevantes às
   APIs que tocará.
3. Execute `harbor status --json` e siga o contrato do Harbor antes de iniciar qualquer
   servidor local. Não crie runtime duplicado.
4. Inspecione os temas atuais em src/lib/themes.ts, src/app/globals.css, app-shell,
   theme-selector, timeline, notes-chat, telas de jogo, ranking, biblioteca, perfil,
   configurações, diálogos e reward-celebration.
5. Registre um reference lock e um decision ledger curtos no seu plano. Preserve os papéis
   de cor, material, mídia e interação definidos no documento.
6. Verifique `git status` e preserve integralmente mudanças preexistentes do usuário.

ESCOPO OBRIGATÓRIO DE V1

1. Registrar `cosmic-campfire` como tema selecionável, inicialmente público para revisão,
   sem migration e sem tocar em dados de produção.
2. Criar fundo ilustrado original responsivo para desktop e mobile. Use geração de imagem
   se disponível e apropriada; caso contrário, crie uma ilustração SVG original, deliberada
   e suficientemente rica. Não substitua a mídia principal por gradientes/blob genéricos.
3. Definir tokens completos: canvas, superfícies, texto, hairlines, acentos por função,
   semânticas, sombras, raios, tipografia e movimento.
4. Transformar shell, sidebar/header/bottom nav e símbolo temático sem prejudicar navegação.
5. Tratar jogo do mês como alvo da expedição atual.
6. Tratar ranking/votação como manifesto/carta estelar, mantendo hierarquia e semânticas.
7. Tratar biblioteca, descoberta e cards como arquivo de expedições, mantendo capas
   protagonistas e scrolling leve.
8. Tratar detalhe do jogo como dossiê de exploração.
9. Tratar anotações como diário de bordo; imagens anexadas como registros de sonda.
10. Implementar a thread de transmissões: comentário raiz como fonte; respostas conectadas
    por curvas originais; nós; foco/hover da ramificação; pulso único para item novo; versão
    simplificada em mobile; DOM e leitura por screen reader convencionais. Não curvar texto,
    não copiar glifos e não permitir linhas sobre o conteúdo.
11. Tematizar ciclos sem sugerir perda/reset de dados.
12. Tematizar diálogos, popups, loading, estados vazios, perfil, configurações e recompensa.
13. Adicionar linguagem contextual curta como “Registro atualizado” somente quando ela
    acompanha e não substitui a ação real.
14. Implementar preferência de efeitos sonoros específica do tema, desligada por padrão,
    persistida localmente e com controle imediato. Criar um sound pack mínimo original,
    preferencialmente com Web Audio: encaixe de navegação, confirmação, chirp de atividade e
    recompensa. Nada em hover, nada antes de gesto do usuário, nenhum som oficial ou imitado.
15. Garantir experiência equivalente com `prefers-reduced-motion` e a preferência já
    existente no app.

NÃO IMPLEMENTAR NESTA ENTREGA

- mapa de rumores;
- modo fogueira/reunião;
- evento de 22 minutos;
- música colaborativa;
- qualquer migration ou mudança destrutiva;
- sistema persistido de spoiler que exija schema;
- refactors amplos sem relação com o tema.

REGRAS DE ARTE E UX

- O fundamento é artesanal/cósmico, não HUD sci-fi azul.
- Âmbar é ação/seleção/calor; ciano é sinal/não lido/descoberta; lilás é conexão.
- Preserve as cores semânticas de voto, concluído, backlog, sucesso, aviso e perigo.
- Não use indigo/violet como acento dominante.
- Madeira e papel aparecem em poucas superfícies de destaque, não em todos os cards.
- Não use glassmorphism como solução padrão.
- Texto funcional permanece reto, legível e de alto contraste.
- Use no máximo duas famílias tipográficas; display apenas em títulos curtos.
- Cada animação deve servir feedback, continuidade ou hierarquia.
- Sons e motivos visuais só aparecem quando representam estado real.
- O tema deve continuar reconhecível se o nome e o logo forem ocultados.

ACESSIBILIDADE E DESEMPENHO

- WCAG AA: 4.5:1 texto normal, 3:1 texto grande e controles.
- Foco visível, estados redundantes além de cor e alvos de toque adequados.
- Testar zoom 200%, teclado e leitor de tela na thread.
- Movimento reduzido remove órbitas, partículas, pulsos e transformações amplas.
- Sem vídeo de fundo, sem filtros pesados repetidos e sem loops em muitos elementos.
- Imagens responsivas/comprimidas e scrolling fluido em listas e comentários.

PROCESSO DE QUALIDADE OBRIGATÓRIO

1. Implemente por etapas e mantenha uma única direção visual; não misture referências em
   uma média segura.
2. Rode lint e build e corrija regressões relacionadas.
3. Inicie ou reutilize o runtime pelo Harbor.
4. Faça QA visual real no navegador compartilhado em pelo menos 390x844 e 1440x900.
5. Inspecione: home/jogo do mês, ranking, biblioteca, detalhe, comentários com respostas,
   anotações com e sem imagem, perfil, configurações/seletor, popup, dialog, estado vazio,
   loading e recompensa.
6. Compare cada tela com o reference lock. Corrija deriva de paleta, papel de tokens,
   excesso de textura, genericidade e inconsistência entre mobile/desktop.
7. Teste troca de tema, persistência, primeira pintura, movimento reduzido, áudio desligado
   por padrão, ativação do áudio e ausência de vazamento de estilo/som para outros temas.
8. Verifique console e desempenho perceptível em scroll.
9. Não considere a tarefa concluída enquanto a primeira viewport ainda puder ser confundida
   com um tema espacial genérico.

CRITÉRIO DE ENTREGA

Entregue a implementação completa e polida, não apenas scaffolding. No handoff final:
- resuma o que mudou;
- liste os assets originais criados;
- indique os arquivos principais;
- reporte lint/build e os tamanhos de viewport verificados;
- descreva a validação de acessibilidade, movimento reduzido, áudio e troca de tema;
- registre qualquer limitação real restante sem apresentar feature futura como concluída.
```

