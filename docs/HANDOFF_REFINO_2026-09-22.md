# Retomada do refino — checkpoint de 22/09/2026

O usuário autorizou refinar o restante do catálogo local; a promoção a novo padrão depende da
aprovação dele depois de testar. **Restam 590 elegíveis**, incluindo um jogo interrompido. Worker
e sequência de lotes foram encerrados graciosamente por limite de uso do provedor; sem lock ativo.

Pedido posterior: adicionar **mais 1.000 jogos**. Interpretação operacional registrada no chat:
terminar os 590 refinos do primeiro conjunto e ampliar de 1.000 para 2.000 identidades usando as
posições 1.001–2.000 do índice existente. O índice tem 10.000 registros; o próximo recorte contém
1.000 QIDs distintos. Coletar esses novos mil com a política nova de mídia já integrada, depois
refinar suas lacunas, revisar trailers e deixar a UI local disponível. A estratégia continua
experimental até aprovação do usuário; não mover a tag `v0-stable`.

Uma continuação automática substituiu o agendamento antigo: `agent-schedule:035a3bb9-e947-4496-85e7-e3282fb6a7e5`,
condicionada a Codex Primary ≥20%, com novas continuações abaixo de 5%. O orçamento estava em 2%
na checagem de 22/09 às 19:14 (America/Fortaleza), portanto nenhum novo worker foi iniciado.

<details><summary>Estado e evidências</summary>

- Branch `feat/public-platform-monorepo`. A tag `v0-stable` permanece no baseline `b5f33a5`.
- Os 250 do benchmark anterior estão aplicados (124 capas, quatro trailers após rejeitar skins de
  LoL). Nesta rodada adicional: 125 jogos concluídos e um parcialmente tentado, 69 capas alteradas
  e dois trailers novos; 372 requisições / 29.659.267 bytes. Não somar os attempts como jogos únicos:
  Half-Life: Blue Shift foi interrompido e depois retomado.
- Novo vídeo de Yoshi and the Mysterious Book é trailer panorâmico italiano; Professor Layton and
  the New World of Steam é trailer LEVEL5 VISION 2026. Títulos/contexto conferidos, playback não.
- Catálogo atual: `.local/catalog-mvp/catalog.json`, capas `covers/<UUID>.webp`. Resultados ficam
  disponíveis no app real via revision/URL versionada, sem restart. Histórico de capas preservado.
- Comparação dos mil jogos com o snapshot anterior à rodada confirmou nomes, aliases, sinopses,
  plataformas, gêneros, lançamentos, nota/duração e jobs intactos. Nenhum banco de produção tocado.
- Relatórios em `.local/catalog-mvp/benchmarks/`: `2026-09-22T18-10-05.570Z` (71 attempts, pausa de
  RAM), `2026-09-22T18-16-49.313Z` (50, completo), `2026-09-22T18-20-52.321Z` (seis, pausa por budget).
- Último jogo parcial: Road to Vostok, UUID `152bf232-aff2-506c-9cfd-a3663dd819b9`. Pode já ter capa
  melhorada; preservá-la. `needsRefinement` agora recoloca registros com issue `Stopped` na seleção
  imediatamente; não precisa editar o snapshot para retomá-lo. Cooldowns por fonte continuam válidos.
- O benchmark agora retorna exit code 1 quando incompleto, inclusive pausa, impedindo que um loop
  prossiga automaticamente depois de atingir a proteção de recursos.

</details>

<details><summary>Como continuar com poucos recursos</summary>

1. Ler instruções/skills e verificar `harbor status --json`, memória/disco e lock. Reutilizar
   `clube-do-jogo/fullstack` e `auth`, saudáveis na última observação; não iniciar servidores extras.
2. Preferir lotes **de 50**: houve queda externa de memória abaixo de 1,5 GB, a proteção pausou
   corretamente e a RAM recuperou. Os lotes menores diminuem o volume de entidades carregadas.
3. Rodar `npm run catalog:refine-benchmark -- 50` com supervisão; repetir sequencialmente até não
   haver elegíveis. Recalcular a quantidade, não presumir 590 se outro agente tiver avançado. Em caso
   de pausa, esperar a memória recuperar (idealmente >3 GB); nunca encerrar projetos alheios.
4. Revisar os trailers novos por título/contexto; rejeitar skins, música, DLC, sequel incorreta etc.
   Correção: `npm run catalog:mvp -- refine --id UUID --limit 1 --reject-trailer "motivo"`.
5. Conferir relatório `complete`, preservação dos campos/jobs, contagem restante e worker encerrado.
   Atualizar fact-check e documento operacional; entregar link do app para aprovação, sem nova tag
   estável/promover padrão antes dela. Não reivindicar reprodução ou aprovação visual total sem teste.

App: http://127.0.0.1:43122/jogos ; login local `catalogo@local.test` / `Catalogo-local-2026!`.
Não reutilizar o E2E social para simples inspeção: ele modifica votos/backlog. Probe read-only
existente: `scripts/verify-local-media.mjs`, mas evitar browser adicional enquanto recursos escassos.

Snapshot de recuperação desta pausa: `.local/catalog-checkpoints/refinement-paused-20260922-1821.tar.gz`
(gerado fora do Git; contém catálogo, índice e capas). Não restaurar revisão antiga diretamente na
projeção SQL: rollback precisa publicar conteúdo anterior com revisão maior. O checkpoint Git não
contém os dados ignorados de `.local`.

</details>
