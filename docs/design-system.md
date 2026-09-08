# Fundação visual

As telas da versão pública reutilizam os tokens de `apps/web/src/app/globals.css`, as primitives
Radix existentes e a tipografia da aplicação. Rotas de clubes expõem o nome do clube; a biblioteca
pessoal mantém seu próprio contexto. A mudança não redefine a identidade visual dos temas.

<details><summary>Convenções compartilhadas</summary>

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
- Labels persistentes, foco visível, skip link, `aria-live`, `aria-busy`, contraste e redução responsiva
  são requisitos. Cor nunca é o único indicador de estado.
- HTML/CSS/JS são servidos pelo aplicativo Node interno, sem dependência runtime nova e sem imagens,
  fontes remotas ou layout influenciado por conteúdo do catálogo.

</details>
