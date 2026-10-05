# Fundação visual

As telas da versão pública reutilizam os tokens de `apps/web/src/app/globals.css`, as primitives
Radix existentes e a tipografia da aplicação. Rotas de clubes expõem o nome do clube; a biblioteca
pessoal mantém seu próprio contexto. A mudança não redefine a identidade visual dos temas.

<details><summary>Superfície local do catálogo MVP</summary>

O ambiente `clube-do-jogo/mvp` usa somente o tema original e uma composição editorial: grade de
pôsteres, ficha com capa/sinopse/plataformas antes das ações e fontes/datas sob disclosure. Biblioteca
pessoal e escolha do clube possuem contextos e armazenamento independentes. Artes horizontais
preservam conteúdo e logo, com fundo desfocado; não são recortadas para simular uma capa vertical.
O player externo só é montado após ação explícita. Não há notas, membros ou estatísticas fictícias.

A referência visual consultada foi a
[ficha do Letterboxd](https://mobbin.com/screens/64fa6acf-3fc9-4593-a011-1fd3d5f33996).
Os limites deste modo local e sua relação com os fluxos normais estão em
[Catálogo local — MVP](catalog-local-mvp.md). Ele não redefine o shell de produção.

</details>

<details><summary>Convenções compartilhadas</summary>

- `GameCover` preserva a geometria do card e mostra artes horizontais inteiras
  (`contain`, fundo sólido discreto), sem duplicar downloads ou aplicar blur.
  Retratos mantêm o enquadramento existente; imagens são lazy/async por padrão.
  Na ficha, ausência de trailer usa a capa inteira. Para retratos, uma duplicata decorativa
  ampliada com blur leve de 6 px e camada preta a 55% preenche as laterais, sem cortar a capa principal.
  O destaque reserva a proporção do vídeo e respeita a altura mobile; uma única capa não simula
  galeria. Artes horizontais continuam inteiras, sem substituição automática por screenshots.
- Formulários de conta/configuração usam largura máxima legível, labels persistentes e feedback
  de erro/sucesso. Ações pendentes bloqueiam envio duplicado.
- Desktop usa seletor de clubes na sidebar; mobile oferece acesso a clubes no app bar.
- Cores de tema são decorativas; estados e permissões possuem texto explícito.
- Elementos originais substituem símbolos de franquias. IDs legados são aliases de migração.
- Referências locais: shell, telas de biblioteca e diálogos anteriores preservados no baseline
  `ac07edf`; inspeção no navegador da rota `/clubes`. A verificação visual ainda não equivale a
  uma auditoria completa de todos os temas e tamanhos.

</details>

<details><summary>Catalog Studio interno</summary>

- Interface operacional independente dos temas dos clubes: fundo neutro escuro, densidade de dados
  alta, acento verde-água e estados sempre acompanhados por texto.
- Sidebar fixa com scroll próprio; em telas estreitas vira cabeçalho de fluxo normal. Tabelas podem
  rolar horizontalmente sem alargar a página e controles preservam alvo mínimo de 38 px.
- A visão geral começa por cobertura/fila; detalhes mostram ficha e proveniência antes das ações.
  Aprovar/rejeitar só aparece depois de abrir a ficha, para reduzir decisões sem inspeção.
- A ficha editorial dá prioridade ao conteúdo do jogo: capa e descrição no início, dados agrupados por
  assunto e abas para ficha, mídia, fontes e JSON avançado. Mídia candidata usa geometria reservada,
  preview remoto autenticado e sempre mantém estado de direitos e link para a origem visíveis.
- Em desktop, conteúdo e decisão formam um workspace com inspector lateral; em telas estreitas, o
  contexto da decisão antecede a ficha e a mídia passa a uma coluna. A fila continua densa para
  comparação, sem transportar a composição de cards da ficha para tabelas operacionais.
- Labels persistentes, foco visível, skip link, `aria-live`, `aria-busy`, contraste e redução responsiva
  são requisitos. Cor nunca é o único indicador de estado.
- HTML/CSS/JS são servidos pelo aplicativo Node interno, sem dependência runtime nova e sem imagens,
  fontes remotas ou layout influenciado por conteúdo do catálogo.

</details>

<details><summary>Referências da revisão editorial</summary>

- [Circle — moderação](https://mobbin.com/screens/431f986a-ed6a-4356-b35c-feb4c02b5883):
  decisão aparece junto ao conteúdo inspecionado, não na listagem abstrata.
- [ClassDojo — revisão de mídia](https://mobbin.com/screens/8767e826-c7af-478c-a797-8a02b71f4006):
  mídia ocupa a área principal enquanto contexto e aprovação permanecem num inspector adjacente.
- [Reddit — fila de moderação](https://mobbin.com/screens/c20fd251-fbfe-471b-b3a4-c0175cf1ada4):
  a fila usa densidade e ações diretas, distinta da tela de detalhe.

As referências sustentam hierarquia e composição observadas nas imagens; não comprovam
responsividade, acessibilidade ou eficácia do fluxo do Clube do Jogo.

</details>
