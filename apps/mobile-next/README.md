# Clube do Jogo (app, rebuild)

Expo SDK 58 app that replaces `apps/mobile`. Installs beside it as `com.clubedojogo.mobile.next`
("Clube do Jogo Next", scheme `clubedojogo-next`). Decisions and pitfalls: `docs/app-nativo.md`.

## Run

- `npm run mobile-next:start` serves the dev client (Metro).
- Dev build: `npx expo prebuild --platform android --no-install`, then in `android/`
  `flock /tmp/clube-gradle.lock ./gradlew assembleDebug -PreactNativeArchitectures=x86_64`.
  Local builds only. Never edit `android/` or `ios/`; native changes go through config plugins.
- Without `EXPO_PUBLIC_SUPABASE_URL`/`EXPO_PUBLIC_SUPABASE_ANON_KEY` the app runs in demo mode. Point a dev
  build only at a local Supabase stack, never at production.
- `EXPO_PUBLIC_UNLOCK_ALL_THEMES=true` unlocks reward themes in dev builds, like the web's local flag.
- Dev builds hide the dev menu's floating tools button (it covers the header's trailing button). Open the menu
  with `m` in Metro or `adb shell input keyevent 82`; `EXPO_PUBLIC_DEV_TOOLS_BUTTON=true` brings the button back.
- `.maestro/kit-menus.yaml` opens the kit's menus, a sheet menu and a select (`maestro test .maestro/kit-menus.yaml`).
- Checks: `npm run typecheck:mobile-next`, `npm run mobile-next:doctor`, `npm run mobile-next:export`, `npm run lint`.

## Layout

- `src/app`: routes at the web's paths (Expo Router). A route file only renders an area component.
- `src/areas/<area>`: screens of one area (games, club, library…).
- `src/components`: pieces shared by areas (game card, game menu, registro sheet).
- `src/ui`: the kit (see `src/ui/README.md`). `/dev/ui` shows every component in every theme.
- `src/shell`: tab bar, nav floor, auth gate, page frame, route helpers.
- `src/boot`, `src/state`, `src/platform`: session, data client, query client, push, notes queue.
- `src/lib/nav.ts`: `go(path)` and `goBack()`; `src/lib/nav-intent.ts` maps web and legacy URLs to app paths.
- Data hooks shared with the web live in `packages/client`; rules and copy in `packages/domain`.
