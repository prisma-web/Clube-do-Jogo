# Clube do Jogo (app)

Expo SDK 58 app for Android and iOS, the same product as the web (`apps/web`). Decisions, parity rules and
pitfalls: `docs/app-nativo.md`. Releases: `docs/mobile-release.md`.

## Identity

- Preview and production builds (`APP_VARIANT=preview|production`) take `EXPO_APPLICATION_ID` (production:
  `com.clubedojogo.mobile`), the name "Clube do Jogo" and the scheme `clubedojogo`.
- Local development builds (the default) are `com.clubedojogo.mobile.next`, "Clube do Jogo Next", scheme
  `clubedojogo-next`, so they install beside the production app.

## Run

- `npm run mobile:start` serves the dev client (Metro).
- Dev build: `npx expo prebuild --platform android --no-install`, then in `android/`
  `flock /tmp/clube-gradle.lock ./gradlew assembleDebug -PreactNativeArchitectures=x86_64`.
  Local builds only. Never edit `android/` or `ios/`; native changes go through config plugins (`plugins/`). A
  leftover `android/` from a release build turns the next dev build into a production one: prebuild again.
- Without `EXPO_PUBLIC_SUPABASE_URL` and a publishable key the app runs in demo mode. A dev build refuses a
  Supabase that is not local, so point it only at a local stack, never at production. Variables: `.env.example`.
- `EXPO_PUBLIC_UNLOCK_ALL_THEMES=true` unlocks reward themes in dev builds, like the web's local flag.
- Dev builds hide the dev menu's floating tools button (it covers the header's trailing button). Open the menu
  with `m` in Metro or `adb shell input keyevent 82`; `EXPO_PUBLIC_DEV_TOOLS_BUTTON=true` brings the button back.
- `.maestro/kit-menus.yaml` opens the kit's menus, a sheet menu and a select (`maestro test .maestro/kit-menus.yaml`).
- Checks: `npm run typecheck:mobile`, `npm run test:mobile`, `npm run mobile:doctor`, `npm run mobile:export`,
  `npm run lint`.
- Icons: `npm run icons --workspace @clube-do-jogo/mobile` rewrites `src/ui/icons.gen.ts` from the Lucide icons
  both apps import.

## Layout

- `src/app`: routes at the web's paths (Expo Router). A route file only renders an area component.
- `src/areas/<area>`: screens of one area (games, club, library…).
- `src/components`: pieces shared by areas (game card, game menu, registro sheet).
- `src/ui`: the kit (see `src/ui/README.md`). `/dev/ui` shows every component in every theme.
- `src/shell`: tab bar, main tab pager (`TabPages.tsx`), nav floor, auth gate, page frame, route helpers.
- `src/boot`, `src/state`, `src/platform`: session, data client, query client and its persisted cache, push, notes
  queue, navigation timing (`EXPO_PUBLIC_NAV_PERF=1`, see `docs/app-nativo.md` → Navigation and caching).
- `src/lib/nav.ts`: `go(path)` and `goBack()`; `src/lib/nav-intent.ts` maps web and legacy URLs to app paths.
- `src/theme/*.generated.*`: written by `npm run themes:generate`, never by hand.
- `fastlane/`, `Gemfile`: the iOS release lane (`docs/mobile-release.md`).
- Data hooks shared with the web live in `packages/client`; rules and copy in `packages/domain`.
