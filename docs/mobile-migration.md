# Migração mobile

O Next continua sendo a aplicação web e a camada de APIs. O app Expo em `apps/mobile` (`@clube-do-jogo/mobile`) atende Android e iOS. As regras vivem em `packages/domain`, as operações de dados em `packages/data` e os hooks de dados compartilhados em `packages/client`; a web e o app usam os três.

## Histórico

1. **Prova de conceito.** Uma casca Capacitor sobre a web (`src/mobile`, `src/lib/navigation.tsx`, `src/lib/mobile-cors.ts`). Foi removida; a web voltou a usar `next/link`, `next/navigation` e `next/image` diretamente.
2. **Primeiro app Expo** (`apps/mobile`). Telas próprias em StyleSheet, com paleta mantida à mão. Publicou todos os APKs e builds de TestFlight até a troca.
3. **App refeito** (dezembro de 2026, em `apps/mobile-next`). Mesmas rotas que a web, kit de UI próprio, temas gerados da mesma fonte que a web e mecanismos nativos no lugar das imitações da web. As decisões e armadilhas estão em [app-nativo.md](./app-nativo.md).
4. **Troca** (10 de dezembro de 2026). O app refeito passou a ser `apps/mobile` e o primeiro app saiu do repositório. O release continua igual: mesmo `applicationId` de produção, mesma keystore, esquema `clubedojogo`, canal de atualização do APK pelo GitHub Release e `versionCode` derivado da tag, que segue subindo. Os testes do primeiro app que cobriam módulos mantidos pelo app novo (transporte da API, push, fila e cache de notas, sessão do clube, plugins de assinatura e de timeouts, configuração do app) ficaram em `tests/mobile`; os demais saíram com ele.

O app de desenvolvimento usa outra identidade (`com.clubedojogo.mobile.next`, "Clube do Jogo Next", esquema `clubedojogo-next`) para ficar instalado ao lado do app de produção.

## Executar o app

Instale as dependências na raiz com `npm ci`. Comandos, variáveis e layout do código estão em [apps/mobile/README.md](../apps/mobile/README.md). Sem `EXPO_PUBLIC_SUPABASE_*`, o app abre em modo demonstração. Um build de desenvolvimento recusa um Supabase que não seja local.

O transporte nativo em `apps/mobile/src/platform/api.ts` chama as rotas `/api` da origem configurada com a sessão em Bearer. `apps/web/src/proxy.ts` autentica essas chamadas; o servidor valida o usuário e o banco continua aplicando RLS.

## Domínio compartilhado

`@clube-do-jogo/domain` exporta tipos, ranking, transições de progresso, datas, conversões de nota, temas, rótulos e o demo (`@clube-do-jogo/domain/demo`). `demoRanking` recebe a fórmula como argumento opcional e nunca lê variáveis de ambiente.

Execute `npm run mobile:reuse` para listar os imports e reexports diretos de `domain` e `data` na web e no app. O inventário inclui tipos e conta uma fachada web uma vez; não mede percentual de UI compartilhada nem detecta duplicação semântica.

## Verificação

- `npm run test:domain`, `npm run test:data`, `npm run test:mobile` e `npm run test:api` rodam sem credenciais.
- `npm run typecheck:mobile`, `npm run mobile:doctor` e `npm run mobile:export` conferem o app; o workflow `workspaces.yml` roda o Expo Doctor e a exportação Android/iOS em todo PR, sem credenciais de produção.
- `tests/data/local-contracts.test.ts` exige opt-in e recusa URLs fora do Supabase local dedicado em `127.0.0.1:55421`. Ele valida sessão, voto, progresso, permissões por conta e privacidade de notas; sem configuração, informa os testes ignorados. Não deve ser apontado para produção.
- O fluxo Maestro em `apps/mobile/.maestro` exercita os menus do kit no build de desenvolvimento.

## Simulador iOS

Use o UDID dedicado e aplique a redução máxima do SimSlim antes de testar. Confira `simslim status` e `verify` no Mac que hospeda o simulador. Uma exceção precisa corresponder ao recurso necessário para o cenário.

Ao construir diretamente com `xcodebuild`, preserve a assinatura local para o simulador. O build testado com `CODE_SIGNING_ALLOWED=NO` fez a leitura de Keychain do Expo Notifications falhar com `-34018`. Recompilar com `CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=-` corrigiu essa falha, mantendo o SimSlim com todas as categorias reduzidas. Isso não configura assinatura para distribuição.

## Assets dos temas

As cores, raios, fontes, padrões e pinturas dos temas vêm de `npm run themes:generate` (veja `AGENTS.md`). As imagens de cena que o app usa ficam em `apps/mobile/assets/themes/`, cópias dos arquivos de `apps/web/public/themes`: o app não importa nada de `apps/web`. As fontes ficam em `apps/mobile/assets/fonts/`, e o verso da carta da votação rápida sai de `node scripts/quick-card-back.mjs`.
