# Web and app: one product, two front ends

Read this before changing anything a member sees, on either side. It is the rule for every feature that exists on
the web (`apps/web`) and in the Expo app (`apps/mobile`). It follows what worked in Simple Life
(`~/Projects/time-tracker/code/docs/nativo.md`), adapted to this project.

## Principles

1. **Paired, always.** What exists on one exists on the other: the same business rules, the same flows, the same
   copy and the same look in every theme. The web is today the reference for what the product does and how it looks,
   because it is where features land first. The app must match it in result, not in implementation.
2. **Shared once.** Rules live in `packages/domain`, data access in `packages/data`, member-facing names in
   `packages/domain/src/labels.ts`, theme values in one source generated for both apps. An app never re-types a rule,
   a label, a colour, a radius or a font. If the logic you need sits inside a web component, move it to a package
   first and make both apps call it.
3. **Native mechanisms, never ports of web imitations.** Much of the web imitates the phone: sheets you drag, pages
   that stack and slide, Back closing the topmost layer, the keyboard pushing a field into view, swiping between the tabs inside a page,
   remembering scroll, pull to refresh, `navigator.vibrate`. In the app these are the system's job (or a maintained
   native library's). Porting the web's imitation to the app is adapting an adaptation of the app itself; it is what
   makes a native app feel janky.
4. **Product interactions are not imitations.** The hold wheel on game cards and tabs, the quick-voting card deck
   (deal, flip, swipe), the card art, theme scenes and celebrations are part of the product's identity. The app has
   all of them, with the same look and behaviour, built natively (Gesture Handler + Reanimated on the UI thread,
   haptics) rather than with the web's DOM tricks.
5. **Look up in this order** for any interaction: a kit component (`apps/mobile/src/ui`) → a system mechanism via
   Expo or a maintained Fabric library → Reanimated + Gesture Handler. JavaScript on every frame, never.
   **Prefer a well-known, robust library to building from scratch.** When a widely used, maintained library solves
   the problem well (pagers, tab views, lists, sheets, gestures, animation engines such as Skia, Rive or Lottie,
   image handling, caching), use it rather than hand-rolling the same thing, on the app and on the web. Build our
   own only when no such library fits; record the choice in the Decisions table below.
6. **Smooth first.** Nothing animates while what it shows is still loading: images, fonts and code an animation needs
   are prefetched and decoded before it starts (on entering the screen or on press-in), with a loading state if they
   are not ready. Check animations in a release build on a device, not only in dev. Showpiece animations (the deck
   deal, celebrations, theme scenes) follow [animacoes.md](./animacoes.md): prepare backstage, rasterize what flies,
   one clock with a capped step, only `transform` and `opacity` per frame.
7. **Platform-only features are allowed and recorded.** Push, haptics, the share sheet, the offline notes queue,
   pinch-zoom galleries exist where the platform gives them. List them under "Differences" below so nobody "fixes"
   them away.

## Same change, both apps

A PR that adds or changes something a member notices changes both apps, or adds a row to "Pending on the other side"
below with the PR number and why it waits. A parity review compares the changed screens side by side (web at 390 px
and the app on an emulator) in every theme the change touches.

## Pending on the other side

| PR | Change | Missing on | Why it waits |
| --- | --- | --- | --- |
| kit (Dec 2026) | Calendar maths and date labels in `packages/domain/src/calendar.ts` | web (`components/ui/date-picker.tsx` keeps its own copy) | The app lane may not edit `apps/web`; switch the web to the package |
| kit (Dec 2026) | `catalog-cover.ts`, `club-art.ts`, `voteChoiceAriaLabel`, `voteLimitReachedHint` in `packages/domain` | web (keeps its own copies) | Same; switch the web to the package |
| kit (Dec 2026) | Per-theme tables `choiceLooks` (`vote.tsx`), `clubArtColors` (`club-mark.tsx`) typed in the app (medals now read the generated theme) | both | Move them to the generated theme source |
| theme material (Dec 2026) | Scene art copied into `apps/mobile/assets/themes/` (`luminous-grove/forest-mobile.webp`, `cosmic-campfire/hearth-mobile-v2.webp`, `hearth-planet.webp`, `hearth-flame-{back,main,front}.webp`) from `apps/web/public/themes/` | both | The assets should move to a shared package both apps read |
| theme material (Dec 2026) | Scene layers (Bosque Luminoso's veil, glow and fireflies; Fogueira Cósmica's light layers, fire geometry and keyframes) typed in `apps/mobile/src/shell/scenes.tsx` from the web's `styles/themes/luminous-grove.css` and `cosmic-campfire.css` | both | Move the scene values into the theme source (`scripts/themes/tokens.mjs`) so both apps read them; needs a web change |
| theme material (Dec 2026) | Ilha Pacífica's scallop geometry (15 × 8 px tile, 7.5 px circles, 2 px lift) in `SCALLOP` (`apps/mobile/src/ui/screen.tsx`) and in `peaceful-island.css` `.shell-topbar::after`; colours come from `topbar-fill` and `topbar-scallop` | both | Move the geometry into the theme source with the scene values |
| club admin (Dec 2026) | Meeting "Conversa" tab (`encontros/[id]`) | app | The conversation module belongs to the club lane; the meeting page shows only the "Encontro" content |
| club admin (Dec 2026) | Invite and meeting links opening the app (`/convite/*`, `/c/*/encontros/*`) | app | Needs Android `intentFilters` with `autoVerify` plus `/.well-known/assetlinks.json` on the site, and iOS `associatedDomains`; `+native-intent.tsx` already maps the paths |
| kit (Dec 2026) | Owned platforms in the registro form's platform list | app | No client hook for the member's platforms yet; the app offers the game's platforms and "Outra" |
| desktop web (Dec 2026) | Public reviews and public lists that include a game ("Resenhas", "Em listas") and "Parecidos" on the game page (`/api/games/<id>/reviews`, `/lists`) | app and phone web | Built with the desktop game page; the phone layouts wait for their own design |

## Differences on purpose

| Feature | Web | App | Why |
| --- | --- | --- | --- |
| Sheets, page stack, Back, keyboard, in-page tabs | imitated in DOM/CSS | system mechanisms | principle 3 |
| Bottom bar on a page opened from a tab (game, list, profile) | lights the page's section | keeps the tab it was opened from lit | native tab bars push inside the current tab; moving the indicator before the page slid in read as lag |
| Trailer on a game page | while playing, floats at the top (bottom-right chrome on wide screens); back and close sit under the video; the mini player keeps YouTube's controls | back and close sit above the video; the mini player is scaled from the one player, starts bottom-right, drags to any corner, is thrown off to close, and a tap scrolls back to it; a vertical swipe that starts on the inline video scrolls the page and glides on release, while taps and sideways drags stay with the player | the drag and throw are the phone's picture-in-picture manners; scaling never reloads or re-lays the player |
| Offline notes queue | none | durable queue with conflict UI (`formal-verify-pending-notes-mobile`), sent from any screen when the app opens, the network returns or the app comes back to the foreground | the phone loses connection |
| Push | Web Push | native push | platform |
| Buying club premium | checkout in the page | Only the sideloaded Android APK (`EXPO_PUBLIC_DISTRIBUTION` unset or `apk`) sells premium, opening the checkout in the browser. Play builds (`play`) and every iOS build show only the plan state as "Plano do clube": no offers, prices, purchase history, renewal prompts or pointers to paying on the site | store rules on digital goods and on steering to outside payment |
| Desktop layout (900 px and wider) | a narrow rail (optional wide mode) replaces the top and tab bars; wide Início, Buscar with a filter column, club page with an Encontros tab and the conversation as a side panel, wide profile, list ("Capas" / "Com sinopse") and library | none: the app is phone and tablet only | the desktop is a different device; below 900 px the web keeps the phone layout that matches the app |
| Link previews | OpenGraph metadata and images for Início, Buscar, games, lists, profiles, clubs and invites | none | only the site is shared as a link |
| Date and time of a meeting | calendar popover and a typed time | kit calendar and a typed time | no native time picker in the app yet |
| Full-screen photo viewer over a screen | lightbox in the page | RN `Modal` (`PhotoViewer` in `src/areas/games/ImageViewer.tsx`) hosting the shared `ImageViewer` | the viewer must cover the status bar and tab bar and close in place without a route; kit sheets and overlays keep the chrome. Everything else uses the kit |
| Picked images (avatar, club photo, custom cover, note image) | canvas resize to WebP (JPEG where the browser has no WebP); every stored picture is re-encoded, an unreadable one is refused; PNG, JPEG, WebP sources | the same steps (`packages/domain/src/image-encoding.ts`) on the device with `expo-image-manipulator` (`src/components/image-encode.ts`), always WebP; also accepts HEIC/HEIF sources (Android's photo picker returns them) and refuses a result that still carries EXIF or XMP (`mediaImageLabels.keptMetadata`); temporary files are deleted | a phone photo carries its location in EXIF; browsers cannot decode HEIC. GIF notes are stored unchanged on both |
| Brand click and logo (`packages/domain/src/brand-motion.ts`) | the filled `Button` charges while held (shine, four-colour ring preview and a light shake that grows), acts at once on release, shakes harder for 135 ms when charged and only then plays the plim (rendered in the browser from `brandPlimRecipe`), vibrates where `navigator.vibrate` exists and expands the banded ring in an SVG; no pull-to-refresh and no opening animation | the filled `Button` does the same with Skia and `expo-haptics` (a tick every quarter of the charge) and plays pre-rendered WAVs (`npm run sounds:generate`) through `expo-audio`, silent when the phone is on silent or vibrate; pull-to-refresh and the opening overlay (`shell/BrandSplash.tsx`) play the logo's press, "jogando" loop and exit, where each face button sinks into its hole and rests at the bottom (`brandSinkLook`) | browsers already own pull-to-refresh and a site has no opening screen; the phone plays recorded sound and has graded haptics |
| Retrospective card | "Baixar imagem" (PNG drawn on a canvas, 1080 × 1350) and "Compartilhar" (the PNG and the summary text) | "Compartilhar" captures the card shown on screen as a 1080 × 1350 PNG (`react-native-view-shot`) and opens the system share sheet (`expo-sharing`), which saves or sends it; the summary text and link are shared only when the capture fails | saving to the gallery would need `expo-media-library`; the share sheet carries a file, not text |

## Decisions

The rebuild of the app UI (December 2026; it replaced the first app in `apps/mobile` on 10 December, see
`docs/mobile-migration.md`) adopts the stack below; the reasons and rejected options are kept here so a
later change does not undo them by accident. A new library: check Expo SDK 58 / RN 0.88 / Fabric support, record the
reason here, and remove the one it replaces.

| Concern | Choice | Why | Rejected |
| --- | --- | --- | --- |
| Navigation | Expo Router, one native stack (`react-native-screens`) over the tabs; same paths as the web | Inner pages cover the tab bar; the page below stays alive with its scroll; gesture and transition are the system's | One stack per tab |
| Main tabs | Expo Router JS bottom tabs (`expo-router/js-tabs`), no animation, `detachInactiveScreens={false}`, our bar at the root (`src/shell/MainTabs.tsx`); the bar prepares the tab at touch-down and switches at release (`createTabPress` in `packages/domain/src/tab-press.ts`); a tab mounts on first visit (or at the touch-down that prepares it) and freezes (`react-freeze`) when the app is idle after another tab took the screen, judged by the tab navigator's index (not `useIsFocused`, so the tab under a pushed page never blanks); re-tapping the active tab calls `useTabRetap` handlers (`src/shell/tab-retap.ts`) and the visible page scrolls to top (see "Navigation and caching") | The owner wants an instant switch like Instagram and YouTube (Dec 2026); a pager kept all four tabs rendering on every data change | Pager tabs with warm-up (all four rendered together); swiping between main tabs (the owner disliked it) |
| Back | `BackHandler` + stack; the topmost layer (menu, sheet, page) closes first | Android convention | Predictive back while RN 0.88 only receives it on Android 16+ |
| Sheets | `@lodev09/react-native-true-sheet` | System sheet: drag, detents and inner scroll in one gesture; footer rides the keyboard | RN `Modal` with a hand-made drag; `@gorhom/bottom-sheet` |
| Menus, confirms, toasts | Own layer above sheets | Our look, above any sheet, without stealing focus | RN `Modal` (new window: closes the keyboard, swaps system bars) |
| Keyboard | `react-native-keyboard-controller` | Follows the system animation; lifts only a covered field | `KeyboardAvoidingView`, `keyboardDidShow` animations |
| In-page tabs | `react-native-pager-view` 10 as `AnimatedPagerView`, its `onPageScroll` read by a Reanimated worklet (`usePagerPosition` in `src/ui/pager.tsx`, the pattern in pager-view's README); `Segmented` draws the indicator and lit label from that position on the UI thread | The finger drags real content, and the indicator follows the page offset in the same frame without waiting for React | Hand-made pagers; an indicator moved by `onPageSelected` and React state (40–400 ms late on the emulator, and wrong for 150–300 ms during fast swipes) |
| Touch | Gesture Handler `Touchable` | Response does not wait for JS | `Pressable` |
| Lists | FlashList 2: every data list is virtualized. `PageList` via `ScreenList`/`ListScreen` for stack pages or `ScreenTab.list: true` inside `TabScreen`; headers and filters go in `header`, sections become item rows (`getItemType`), card groups use `CardRow` (`src/ui/card-rows.tsx`); horizontal shelves use `HorizontalScroller` with `data`. Game cards (`GameCard`, `GameRow`) are memoized by content and subscribe only to their own status (`useShelfStatus`); the game menu's hooks live once in `GameMenuScope` at the root (and one in `ClubScope`). A `.map()` that renders JSX in `areas/` or `components/` fails lint (`lists/bounded-lists`, `eslint/bounded-lists.mjs`) unless it is small by design and wrapped in `bounded(items, MAX)` with a real named limit (domain, the `packages/data` query, or `src/ui/bounded.ts`); `eslint/bounded-lists-baseline.mjs` only ever goes down. Inner tabs mount the active page first and neighbours after the first idle callback | Recycles and measures itself; a long page no longer mounts every row, and one status change no longer re-renders every card | `FlatList`; progressive reveal of unvirtualized lists (`useRevealCount`, removed) |
| Reorder | `react-native-sortables` | Off the JS thread, auto-scroll | — |
| Animation | Reanimated 4; durations, curves and springs from `packages/domain/src/motion.ts` (the web's `lib/motion.ts` and CSS easings read the same tokens); tools, levels and budgets in `docs/animacoes.md` | UI thread; respects reduced motion | `Animated`, `PanResponder` |
| Authored animation | dotLottie (`@lottiefiles/dotlottie-react-native` / `dotlottie-web`), installed by the first piece that needs it | Open text format agents can edit, one ThorVG runtime on both platforms, state machines, free | Rive (binary editor-only files, free plan exports a splash; criteria to switch in `docs/animacoes.md` 3.1); plain Lottie (`lottie-react-native`) |
| Profile backdrop | One React Native Skia canvas (`areas/profile/ProfileBackdrop.tsx`): graded panels, blurred gaps, cast shadows, dissolve masks and grain recorded into a `Picture`. Each cover is decoded once (`loadCoverArt`) into a copy capped at 1280 px, a pre-blurred back for the gaps and its light, read with the web's sampler (`coverToneOfPixels`); colour and contrast come from `coverGrade`/`coverColorMatrix` (`packages/domain/src/cover-style.ts`) and reach the canvas as a shared value, so a slider never rebuilds the scene. In the cover editor a drag or pinch only moves shared values on the UI thread and React gets the result on release | react-native-svg re-rasterised the whole SVG with its filters and masks on the CPU on every drag frame | Animated SVG props (`useAnimatedProps` on `SvgImage`/`Path`) |
| Animated props on Android | Reanimated static flag `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` (`apps/mobile/package.json`, needs a native rebuild) | `transform` and `opacity` reach the native view without a shadow-tree commit per frame; Reanimated's documented fix for Fabric animation cost (`docs/animacoes.md`) | Per-frame commits of every animated view |
| Quick-voting deck | React Native Skia 2.14 (`@shopify/react-native-skia`): Skia alone draws every card. Faces and the back are painted into raster surfaces on the JS thread (`deck/card-paint.ts`, Geist 800/900 via `Paragraph`, up to 2.5× density), queued by `deck/card-store.ts` (top card first, paused while a finger is down, a card flies or the reason sheet is open; at most 8 faces kept, never one still wanted). A face waits at most 700 ms for its cover, then is painted without it and repainted if the cover arrives. The whole deck is one canvas whose picture is recorded on the UI thread from the card motions; foil only on the top card (`apps/mobile/src/areas/voting/deck/`) | A React Native face above the canvas made a back card show in front for a few frames (v3.8.1), and view capture ran `view.draw` on the main thread; now a frame is a few image draws with no views or React, and nothing runs on the main thread. Opening, finale, particles and sounds share their maths with the web (`packages/domain/src/deck-*.ts`), which draws them with DOM cards and Canvas 2D (`docs/animacoes.md`, history in `docs/animacoes-exemplo-baralho.md`) | `react-native-view-shot` capture into Skia images (main-thread cost, two surfaces out of order); card views with hardware textures; Skia `makeImageFromView` (skips `filter` and `mixBlendMode`) |
| Styling | Uniwind (Tailwind 4) with the web's token names | Web class names mean the same; theme switches without re-render, right at first frame | StyleSheet + a hand-kept palette |
| Themes | One source in `packages/domain/src/theme-tokens.ts`; `npm run themes:generate` writes the web's `themes.generated.css` and the app's `src/theme/themes.generated.css` (one Uniwind `@variant` per theme id, colours resolved, `light` = Retro Tech and `dark` = Clube Neon, `--button-fill` = the button's linear body gradient), `theme-shapes.generated.ts` (radii, fonts, shadows, pattern, scene, Ilha Pacífica's section colours, and every gradient as `paints` data for `react-native-svg`) and `theme-ids.generated.json` (Metro `extraThemes`); `Uniwind.setTheme(<theme id>)` | Identical values, no drift; same `--color-*` names, so `bg-bg-2` means the same on both | Hand-kept copies per app |
| Fonts | Bundled in the app, the same families as the web: Geist, Geist Mono, Nunito, Fredoka, Gelasio (Deluxe, for Georgia) and Domitian (Bosque Luminoso, for Palatino), TTF + licence in `apps/mobile/assets/fonts/`, family names and weights in `themeFontFamilies` | Present at first frame, same letters; Android has no Georgia or Palatino, so the web uses the same open substitutes | System fonts; Georgia/Palatino on the web only |
| Icons | Lucide on both | Same names, same drawing | Ionicons in the app |
| Device prefs | MMKV | Synchronous: theme before first paint | AsyncStorage for prefs |
| Data | `packages/data` `DataClient` + shared query hooks | One rule for both | Supabase calls from screens |
| Query cache | `createQueryClient()` in `packages/client` (fresh 1 min, kept 30 min), used by the app and the web. The signed-in member's cache is persisted by key head with TanStack's `query-async-storage-persister`: to MMKV in the cache directory in the app, to sessionStorage on the web. Dropped on sign-in, sign-out, account switch and demo only; a club switch keeps the cache, because every key that reads the active club carries it (`packages/client/test/keys.test.ts` enforces this). Total budget of ~80k values, newest first, club chat threads never stored, size measured once per data change, writes in an idle callback at most every 10 s and at once on background | A visited screen paints at once, also after a restart, a reload or a club switch; TanStack's persister handles restore, buster and storage-full retries; the write schedule is ours because TanStack's subscriber dehydrates on every cache event | No cache between screens (every page waited for the network); a hand-written dehydrate to MMKV; `persistQueryClientSubscribe`; the web's own `useStaleQuery` cache |
| Builds | Local Gradle/Xcode, serialized; no EAS or Expo cloud | No queue; reproducible | EAS cloud builds |
| Versions | Expo SDK 58.1, RN 0.88.1, React 19.3.0 (pinned for web and app in the root `overrides`), Uniwind 1.14, Gesture Handler 3.3 (hook API), Reanimated 4.7, TrueSheet 4.2, FlashList 2.3, pager-view 10, keyboard-controller 1.22, MMKV 4.3 | One React for the whole workspace: `expo-doctor` passes with no allow-list | A doctor allow-list for two Reacts (removed with `scripts/mobile-dependency-gate.mjs`) |
| Hold menus | Own wheel and list layers (`src/ui/hold-wheel.tsx`, `hold-list.tsx`), the web's geometry and constants, one pan gesture with `activateAfterLongPress` | Same look and drag-to-pick as the web; works under the finger without lifting | System context menu (other look, no wheel) |
| Tab bar | Drawn once at the root, shown where the web shows it (`showsPhoneTabBar` in `packages/domain/src/sections.ts`) | The web keeps the bar on game, list and profile pages too | Router tab bar (hidden on every pushed page) |
| Theme | Device preference in MMKV (`clube-do-jogo:theme`), a profile page paints its owner's theme while open; set before first paint | Same rule as the web; no account or club theme exists there | Theme stored on the account |
| Shared hooks | `packages/client`: session context, query keys, data hooks and mutations (optimistic writes through `writeQuery`/`patchQuery`, invalidations) for the app and the web | One rule and one set of keys for both, without React Native | Copies inside each app |
| Dev data | No `EXPO_PUBLIC_SUPABASE_*` in a dev build → demo mode | A dev build never reaches production data | Dev builds pointed at production |
| Pickers and anchored panels | One popover layer in the top layer (`showPopover` in `overlayStore.ts`, `Popover`, `Select`, `DatePicker`, `TitleMenu`) with the web's look; it measures its content, flips above the anchor when there is no room below and scrolls when taller than the room | Same look as the web's popovers, above sheets, closes on Back | Android's spinner and date dialogs (other look, a new window that closes the sheet's keyboard) |
| Calendar | Days, months and weeks computed in `packages/domain/src/calendar.ts`; month change by swipe on the UI thread | Same weeks (Monday first) and labels as the web | A calendar library |
| Theme backdrop | Drawn per stack page by the root `screenLayout` (`stackPage` in `src/shell/PageFrame.tsx` → `ThemeBackdrop`): background colour, the theme's tiled pattern (`theme-patterns.generated.ts`, SVG `<pattern>` via `SvgXml`), `theme-ambient`, and the scene of Bosque Luminoso and Fogueira Cósmica (`src/shell/scenes.tsx`); page frames (`Screen`, `ScreenList`, `TabScreen`, tab scenes) are transparent. Scene animation runs from one clock per scene (`useFrameCallback`), only on the focused page; it freezes while a sheet, menu, alert or hold menu is open and stops under reduced motion (system or the app preference) | Each page stays opaque, so the native push shows no page through another; the art is identical on every page | One backdrop behind a transparent stack (the page below shows through during every push and pop) |
| Gradients and shadows | Paints are data (`themeShapes[id].paints`, parsed by the generator) drawn by `Paint` (react-native-svg); CSS shadows go to RN `boxShadow` after `nativeShadow` (colours to hex, `inset` split onto an overlay between the paint and the content); button looks per variant (`themeShapes[id].buttons`: stripes, soft fill, step shadows, press depth) come from the same helpers that write the web's hooks | One renderer for buttons, medals, cards, the tab indicator and scenes; repeating and radial gradients work | `experimental_backgroundImage` (Uniwind unwraps it and drops radial ones) |
| Discard guard | `useDiscardGuard(value)` inside a `Sheet`, like the web's; the sheet stops being dismissible while a part is dirty and asks on Back, drag and Cancelar | The web's rule: only what the member typed asks | A `dirty` flag computed by each form |
| Image resizing | `expo-image-manipulator`: load bounded to the largest step, crop, resize, WebP, quality steps from the shared rule | Native decode and encode, no web page in the app; re-encoding drops EXIF | A hidden WebView canvas (removed) |
| Social login | `expo-web-browser` `openAuthSessionAsync` (ASWebAuthenticationSession on iOS, Custom Tabs on Android); the returned callback goes to `/auth/callback`, the one PKCE exchange; while a session is open `+native-intent` hands the same deep link to the session instead of the router (`src/areas/auth/auth-session.ts`). Hermes has no WebCrypto, so `src/platform/web-crypto.ts` gives supabase-js `crypto.subtle.digest` and `getRandomValues` from `expo-crypto` before the client exists: PKCE uses S256, not `plain` | System sign-in sheet that returns to the app; one consumer per code | `Linking.openURL` to the external browser |
| Email code on Cloudflare (shown only while `cf-api` offers it) | The same email step and code step on both, driven by `useEmailCodeSignIn` in `packages/client` with the copy of `packages/domain/src/email-code.ts`. The app uses `textContentType="oneTimeCode"` and `autoComplete="one-time-code"`, the number pad, and the Android back button to return a step; the web uses `autocomplete="one-time-code"`. No deep link: the Worker answers the tokens to the app and sets the cookie on the web | One rule for steps, cooldown and errors; the system fills the code | A link in the email (another browser or app would open it) |
| Google sign-in on Cloudflare (flagged off until `N4b`) | With `EXPO_PUBLIC_CF_API_URL` and `EXPO_PUBLIC_NEON_DATA_API_URL` set, the same `openAuthSessionAsync` opens `cf-api`'s `/v1/auth/google/start` with our own PKCE pair (32 random bytes from `expo-crypto`, S256, `src/areas/auth/pkce.ts`); the verifier stays in memory until `/auth/callback` redeems the code once through `CfAuthPort.exchangeCode`. The refresh token lives in the same `secureSessionStorage` the Supabase session uses (`expo-secure-store`: Keychain on iOS, Keystore-encrypted on Android), under `clube-do-jogo:cf-refresh-token`; a session an older version left in AsyncStorage moves there on first read. AsyncStorage keeps only a mark that this install wrote the key, so a session iOS leaves in the Keychain after an uninstall is discarded. The web starts the same flow with `platform=web` and keeps the refresh token in the Worker's `__Host-` cookie | Same login on both, no Supabase Auth; a verifier never travels in a URL or a log | `expo-auth-session` (another dependency for what `expo-web-browser` and `expo-crypto` already do); AsyncStorage for the tokens (plain text on disk) |
| Loading placeholders | Kit `Skeleton`, `Reveal`, `QueryState` on Reanimated; the rule (`revealPhase` in `packages/domain/src/loading.ts`, shared with the web's `QueryState`): skeleton in the first frame, content the moment it exists, no fade; only busy hints inside a control that keeps its content (search spinners) wait (`loaderStep`, web `useBusyHint`) | The web's look is a plain opacity pulse, no shimmer; Instagram and Nubank draw the skeleton at once | `moti/skeleton`, `react-native-reanimated-skeleton` (gradient shimmer, extra dependency); the 400 ms delay, 300 ms minimum and 160 ms fade of v3.7 (read as waiting) |
| Game covers | One image per cover, one stable tree from first frame to loaded. The shape comes from `?ar=` in the cover URL (`coverAspect`/`coverFit`/`coverTier` in `packages/domain/src/catalog-cover.ts`, written by `fileCatalogCoverUrl` and `scripts/cgdb/release.mjs`), or is measured on load for old URLs (cached per session). A wide cover is shown whole on a glass plate (gradient from the theme's bg-3), with a floor gradient under the art and a sheen plus hairline edges on top. No SVG images, blur or second decode, except one blurred backdrop on the game page poster (`hero`). Below 120px the app draws only the plate. The web's `GameCover` (`apps/web/src/styles/cover.css`) draws the same with one `<img>` and pseudo-elements | Same treatment on every screen, at the cost of one decode | Cropping non-vertical covers like vertical ones; two expo-images + three SVG images + blur per wide cover (froze lists on low-end phones) |
| Card image | `react-native-view-shot` captures the on-screen card; `expo-sharing` shares the file | The image is what the member sees | Redrawing the web's canvas in the app |
| URL | Expo's built-in `URL`/`URLSearchParams` (SDK 58 winter runtime) | Already global | `react-native-url-polyfill` |
| Haptics | `expo-haptics` through `src/ui/haptics.ts`; Android uses `performAndroidHapticsAsync`, with an older constant where the API level lacks one. Product events go through `feedback(event)`, whose event → haptic table is `packages/domain/src/motion-feedback.ts` (`docs/animacoes.md` section 9) | The system's haptic constants and the member's touch-feedback setting; one policy for which events vibrate | Vibrator-based calls on Android |
| Pull to refresh | iOS: the system's `RefreshControl` owns the gesture and the refresh, with a transparent indicator. Android: no `RefreshControl`; `PullMark` (`apps/mobile/src/ui/pull-mark.tsx`) watches with a pan in manual activation and claims the touch itself (activates below the scroll view's slop) when the list is at the top and the finger moves down, so the club mark follows the finger, its four buttons light, and letting go past the distance refreshes. Everywhere the pan fails when the finger lifts. The web keeps the browser's own pull to refresh | On device (Dec 2026) a watching gesture was cancelled the moment `SwipeRefreshLayout` or the scroll view took the touch, so the buttons never lit; Android also draws the transparent spinner as a black arc. A gesture that never ends (a manual gesture left in BEGAN) keeps the gesture root busy and every later tap dies until a scroll cancels it | The system spinner; a gesture that only watches |
| Web toasts | `sonner` (`toast.custom`, one visible toast) with our classes and `styles/toast.css` for placement | Swipe, timers and live region from a library | A hand-made toast |
| Web sheets | Base UI `Drawer` (`@base-ui/react` 1.9) under `Sheet` / `SheetFrame` in `components/ui/sheet.tsx`; our CSS animates its `data-starting-style` / `data-ending-style`; Back and Esc stay on `useBackDismiss` (the topmost sheet takes Esc before the layers under it); a Radix modal that opens sheets hosts them in its own DOM (`SheetHost`) | Spike at 390 px (10 Dec): drag to dismiss with velocity, inner scroll handing off to the drag at the top, horizontal rows keeping their gesture, a Radix menu and `Confirm` inside, typing, Esc, focus trap and Android `CloseWatcher` all passed; it is a full modal dialog (role, focus trap, scroll lock, outside press with `cancel()`, so `keepOpenOnToast` works) and a refused close (discard guard) springs back | `react-modal-sheet` 5.7: no dialog role, focus trap or Esc, so it needs Radix Dialog around it; in the spike that pairing crashed inside a Radix portal and, rendered inline, lost the menu item tap, the `Confirm` tap, typing and Esc. `vaul`: unmaintained. Our own drag physics (`sheet-motion.ts`, removed) |
| Web in-page tabs | Only the active panel renders (`TabPanel` in `components/ui/tab-swipe.tsx`, gesture rules in `tab-swipe-gesture.ts`); a swipe or tab change slides the new panel in (200 ms, skipped under reduced motion) and starts it at its top (`tabStartScroll`); the tab lives in the URL and changes replace the history entry (`use-url-state.ts` keeps only our own history-state fields so Next's `useSearchParams` stays in sync); the indicator animates on change, not with the finger. `loading.tsx` files are real skeletons (`components/ui/route-skeletons.tsx`), never the page itself; revisits are instant through `experimental.staleTimes.dynamic` | The web counterpart of the app's in-page pager, without hidden panels running queries | `embla-carousel-react` with mounted neighbours (snap offsets broke under a padded `relative` main, options re-init killed animations, hidden panels ran queries); `loading.tsx` re-exporting the page (every page mounted twice); CSS scroll-snap; `swiper`; `keen-slider`; our own spring solver |
| Web emoji picker | `frimousse`, data from `emojibase-data` served by `app/emojibase` (the CSP only allows our origin), in Portuguese | Unstyled, small, follows every theme | `emoji-picker-react` (large, own look); the library's default CDN |
| Web image viewer | `yet-another-react-lightbox` 3.33 with its Zoom plugin, inside our Radix `Dialog` (`components/image-viewer.tsx`); counter, caption, per-image action and thumbnail strip are our controls; `useBackDismiss` closes it with Back | Spike (Dec 2026) at 390 px and desktop: both candidates passed pinch, double tap, swipe, pull down to close, keyboard and focus return. YARL is React-controlled (the `?image=` URL state drives it), needs no image sizes, marks the dialog modal, honours reduced motion and ships monthly. Cost: it opens with a fade, not by flying from the thumbnail | `photoswipe` 5.4 (best opening zoom, but every image needs width and height up front, its UI is DOM outside React, no `aria-modal`, last release May 2024); the hand-made viewer (about 840 lines of gesture physics) |
| Web drag-to-reorder | `@dnd-kit/core` 6.3 + `@dnd-kit/sortable` 10 (`components/ui/sortable.tsx`: `SortableList`, `SortableItem`, `Grip`): mouse after 4 px, touch after a 180 ms press (a flick on the grip still scrolls), auto-scroll, keyboard (↑ ↓ on a grip moves at once; Space picks up, arrows carry, Space drops, Esc cancels), announcements in Portuguese (`sortLabels`); one save per drop | Frozen, complete API with sensors, auto-scroll and screen-reader support. Move to `@dnd-kit/react` when it reaches 1.0 | `@dnd-kit/react` 0.x; `@atlaskit/pragmatic-drag-and-drop` (HTML5 drag, weak on touch); motion `Reorder` (no auto-scroll); the hand-made `useSortable` |

## Navigation and caching

What makes the app feel fast between screens. Measured on the emulator with `EXPO_PUBLIC_NAV_PERF=1` (see
"Measuring" below); numbers and method in `outputs/app-polimento-2026-12-10/navegacao/`, and for tabs in
`outputs/app-abas-sem-atraso-2026-12-11/`.

- **The bar prepares at touch-down and switches at release.** `(tabs)/_layout.tsx` renders `MainTabs`
  (`src/shell/MainTabs.tsx`): Expo Router's JS bottom tabs (`expo-router/js-tabs`) with no animation,
  `detachInactiveScreens={false}` and our own bar drawn at the root. One state machine for both apps,
  `createTabPress` (`packages/domain/src/tab-press.ts`):
  - *Prepare* (press-in): the indicator jumps to the tab with no spring and its label lights in the same frame; in
    the next task the destination tab thaws (`prepareTab`, `src/shell/tab-activity.ts`) and, if it was never visited,
    mounts hidden (`preloadTab` dispatches `PRELOAD`). The 60–150 ms the finger is down pays for the reveal.
  - *Commit* (release): `goTab()` (`src/lib/nav.ts`) dispatches `JUMP_TO` (after `POP_TO_TOP` when a page is pushed)
    without Expo Router's routing queue, also for a tab never visited and for a tab link with a query; the switch is
    a visibility flip.
  - *Cancel*: a finger that leaves the tab, or a hold that opens the tab menu (the press is cancelled when the hold
    pan activates), undoes the preparation 48 ms after `PressOut` (`TAB_PRESS_SETTLE_MS`: release sends `PressOut`
    before `Press`, so the commit always comes first).
  Inactive tabs stay attached and `display:none` (no fragment swap, so Android keeps their display lists and the
  react-native-svg bitmaps of every icon and gradient). A tab freezes (`react-freeze`) in an idle callback (1 s
  timeout) after it stops being shown or prepared, never inside the tap's own update. Freezing is judged by the tab
  navigator's index, not `useIsFocused`, so the tab under a pushed page never blanks. Neighbour tabs never mount at
  idle (each would start its queries). On a pushed page the bar keeps the tab the page was opened from lit, as native
  tab bars do. Re-tapping the active tab calls the `useTabRetap` handlers (`src/shell/tab-retap.ts`) and the visible
  page scrolls to top. A screen that must know whether its tab is what the member sees reads `useTabOnScreen(tab)`
  (`src/shell/tab-activity.ts`): true when the tab is the focused main tab and no page or modal covers the tabs,
  updated one frame after the switch so the switch itself never re-renders it.
- **Inner pagers swipe.** A pager inside a tab page (`TabScreen`, `PageTabs`) or a horizontal list keeps the finger,
  also at its first or last page. No inner `TabScreen` pager swipes while a hold menu, popover, alert or sheet is
  open (`useAnyLayerOpen`): the finger belongs to that layer.
- **An inner pager's tabs follow the page, not React.** Every inner pager (`TabScreen`, `PageTabs`, Buscar's
  `JogosPage`) is an `AnimatedPagerView` with `usePagerPosition`, and its `Segmented` gets that `position`: the
  indicator sits at `thumbOffset(position)` and a label lights when `pageAt(position)` reaches it, i.e. at the
  halfway point of a swipe (`src/ui/pager-position.ts`), all on the UI thread. A tap on a segment moves the
  indicator with the control's own spring and lights the label at the press, then hands back to the pager position
  once the pager arrives (1.2 s fallback); it also calls `setPage` at once; the page state (`onChange`, filters) changes inside `startTransition`, so rendering the new
  page never delays the slide. The pager follows a changed index in `useLayoutEffect` against a `target` ref, so a
  stale index from an earlier swipe never pulls it back. Never move an indicator from `onPageSelected` or React
  state. A `Segmented` with no pager keeps its own spring.
- **Mounting inside a tab.** Inner tabs mount the active page first and neighbours after the first idle callback;
  visited pages of a `TabScreen` stay mounted. Pushed pages are the native stack's: the page below stays mounted with
  its scroll.
- **A main tab reopens where it was left.** Its inner tab and filters (`aba`, `ver`, `em`/`q`, `mes`) are kept
  per tab and forgotten when the account changes.
- **Leaving the demo resets all demo state** through `resetDemoSession` (`packages/client/src/demo.ts`: the data
  client's demo data and the client's demo stores), in the app and on the web.
- **Search.** Every search input uses one primitive in `packages/client/src/search.ts` (`useDebouncedSearch`,
  `debouncedSearch`, `useDebouncedValue`): a 300 ms cancellable wait inside the query function, the previous request
  aborted, previous results kept while waiting.
- **One query cache rule.** `createQueryClient()` in `packages/client/src/query-cache.ts`: data is fresh for
  1 minute (`QUERY_TIMES.staleTime`) and kept for 30 minutes after its last screen closes (`gcTime`). A screen
  always paints cached data at once and revalidates in the background (`QueryState` renders `data` whenever there
  is any); hooks set a longer `staleTime` only for data that changes slowly. Never gate a screen on `isFetching`.
- **Persisted cache.** The signed-in member's queries are saved to MMKV (`clube-do-jogo.queries`, key per user)
  in the OS cache directory, which Android Auto Backup and iCloud skip and the OS may empty: it is a cache. TanStack's
  persister and `persistQueryClientRestore` read and write it; `persistQueries` schedules the writes itself: in an
  idle callback at most one every 10 s while queries change, and at once when the app leaves the foreground
  (`flush`). TanStack's own subscriber dehydrates the whole cache on every cache event, which costs JS time on every
  fetch. The cache is dropped on sign-in, sign-out, account switch and demo only; a club switch keeps it, because
  every key that reads the active club carries it (`packages/client/test/keys.test.ts` enforces this). Query keys
  carry the session epoch, so `rescope` rewrites the epoch, drops entries of anyone else and marks every restored
  query invalidated: it paints at once and always refetches when a screen mounts it. Only plain JSON data under the
  heads in `PERSISTED_HEADS` is written, newest first within a total budget of ~80k values (size measured once per
  data change): no account sessions, invites, billing, search, club chat threads, nor data that depends on the club
  without the club in its key (`discovery`). The buster is the native version, build and update id
  (`src/boot/query-storage.ts`) plus `PERSISTED_CACHE.version`: bump the version when a persisted query changes its
  data shape. Entries older than 3 days are discarded. Demo mode is never persisted. A query whose reread failed
  keeps its saved copy, and what reaches the disk is the data without the failure; the copy goes only when the server
  refused the access (`ACCESS_REFUSED`), and a refused copy stays off the disk until the server answers again. A screen
  shows its error only when it has nothing to show (`isLoadingError`, not `isError`). A read that failed under load, by timeout or by the network is not repeated:
  `shouldRetryQuery` reads the reason through `cause`, because `DataError` and `ClubRpcError` carry the member's message outside.
- **Boot.** The member's last session (`src/boot/session-snapshot.ts`, MMKV, checked against member, format version
  and 3 days) ends the splash before the network; memberships, stored club, profile and cycles load in parallel.
  With nothing saved, a cycles read that fails does not fail the session: the account and the club list open, the
  club shows the failure (`failQuery` hands it to `useCycles`, so the club does not wait for a second read) and the
  load is tried again when the app returns to the foreground or the network comes back.
  Switching to a club whose cycles are cached happens at the tap with no skeleton.
- **A session that stops answering.** While no account is open, one screen covers the app and offers another try. With
  the account open, the app and the web keep the screens, hold the reads through `onlineManager` and show one notice
  after 3 s (`SESSION_NOTICE_DELAY_MS`), until the session comes back or the server refuses it. A renewal never replaces
  the demo; only a sign-in does.
- **Who may stay on disk.** `createQueryCacheKeeper` owns the lifecycle and `src/boot/app-provider.tsx` calls it:
  `drop` (sign-in, account switch, demo) stops persisting before it clears memory, or the cleared cache would be
  saved over the stored one; `forget` stops persisting and deletes every stored copy whenever no member is signed
  in by any path (sign-out, before its network calls; an expired or revoked session; MFA pending; no Supabase);
  `start` for a member deletes every other member's copy. Once stopped, a write already scheduled never reaches
  the disk.

Still open: `VotingTab` still reads `useIsFocused` (the deck lane moves it to `useTabOnScreen('clube')`).

Prototype awaiting the owner, app only, not to be released: themed thick card frame, gravity tilt of the top card
(Reanimated's built-in sensor) that brings the foil up while the phone moves, aligned stack, a longer entrance with a
build-up, particles and haptics, and a celebration when the deck ends
(`apps/mobile/src/areas/voting/deck/style.ts` holds every tunable and the app's own entrance timeline). Once approved,
the stack, frame, entrance and celebration move to `packages/domain` and the web before any release.

### Measuring

`EXPO_PUBLIC_NAV_PERF=1` turns on `src/boot/nav-perf.tsx`: every `go()`, `goBack()` and hardware Back logs one
`[navperf]` line to logcat (`adb logcat -s ReactNativeJS`) with `route` (tap to the first frame after the path
changed), `animStart` and `animEnd` (tap to the native stack's `transitionStart` and `transitionEnd`, as the JS
thread receives them), `settled` (tap to the last moment the JS thread was blocked for more than 50 ms or a query
was fetching, closed by 600 ms of quiet), `longestBlock`, `themedRenders` (how many themed components rendered:
calls to `useFill` and `useThemeTokens`, the count that exposes work done outside the page being opened), the cost
of one cache write at that moment (`persistMs`, `persistKB`, `persisted`), and in dev builds React commits, render
time and render time per main tab (`tabs`). Measure with production JS (`npx expo start --dev-client --no-dev
--minify`): dev builds are several times slower. For where the UI thread spends a push, record a Perfetto trace
(sched + atrace `view gfx input` for the app) and read the `Choreographer#doFrame` and `Record View#draw()` slices
after the input event; the scripts and queries are in `outputs/app-polimento-2026-12-10/entrada-paginas/ferramentas/`.
The emulator draws every frame in 33–66 ms at best: compare before and after on the same machine, never against a
phone. Main tabs out of view are frozen (`MainTabs`); inner pages of a `TabScreen` are not.

**Press-in to first frame.** A tab press starts the clock at press-in (`markPress`), not at the release: the
`[navperf]` line then carries `held` (press-in to the commit, i.e. how long the finger was down), `commit` (release
to the destination's layout effect: the switch or push committed in JS), `layout` (release to the pushed page's
`onLayout`, sent by the UI thread after it mounted the page), `frame` (release to the second `requestAnimationFrame`
after the commit: the first frame that can show the destination) and `pressToFrame` (press-in to that frame, the
number to compare with Instagram). The same span is an async trace section `nav:press-to-frame` (`Systrace`), which
lands in Perfetto when the app is traced. On the A54 (release build with `EXPO_PUBLIC_NAV_PERF=1`, wireless
debugging on):

```sh
adb pair <ip:port>; adb connect <ip:port>
adb logcat -c; adb logcat -s ReactNativeJS | grep navperf          # 10 taps per tab, first visit and revisit
adb shell dumpsys gfxinfo <app-id> reset         # then the taps, then:
adb shell dumpsys gfxinfo <app-id> framestats
adb shell perfetto -o /data/misc/perfetto-traces/tabs.pftrace -t 20s -a <app-id> \
  sched freq idle gfx view input am wm dalvik binder_driver react
adb pull /data/misc/perfetto-traces/tabs.pftrace
```

In the trace, read the input event (`deliverInputEvent` DOWN and UP), `nav:press-to-frame`, the UI thread's
`Choreographer#doFrame` of the switch frame (it should hold no `ScreenContainer` fragment work and no long
`Record View#draw()` slices) and the first present in SurfaceFlinger. Pass mark: a revisit shows the destination
within two display frames of the release. `<app-id>` is the release `EXPO_APPLICATION_ID` (`apps/mobile/app.config.ts`, default `com.clubedojogo.mobile.next`). A 240 fps video of the
finger and the screen next to Instagram on the same phone is the reference for what the member feels.

## Page entry

### Respond at the tap

One rule for both apps, for every tap: a page, a main tab, an in-page tab or segment, a filter, "Ver tudo", a sheet
or an action. Banking apps and Instagram are the reference.

- **The tap commits.** The destination appears at once: its header and chrome, and the page in its final layout.
  Nothing waits for data before it changes: no `await` before `go()` / `router.push`, no fetch before a sheet opens,
  no request before a tab switches. The previous page never stays on screen while the next one loads.
- **Frame and body in the first commit, tail after the slide (app).** A pushed page's first commit holds its frame
  (top bar, segmented control, back and share, the top block drawn from what the tapped card knew) and its body:
  cached content, or the body's skeleton. The native slide is a UI-thread animation and every Fabric mount during it
  drops slide frames, so nothing mounts in the middle of it: what is below the fold goes in `AfterEntry` and mounts
  after `transitionEnd`. Mounting the body before the first frame delays the slide's start by the body's render,
  which `AfterEntry` keeps small; mounting it at `transitionStart` (v3.7) made cached content pop in mid-slide.
  `EXPO_PUBLIC_NAV_PERF=1` still rotates the `now`/`start`/`end` body modes so the A54 can confirm the choice.
- **The theme backdrop is drawn before the slide.** `ThemeBackdrop` gives its full-screen ambient `Paint` the window
  size (`size`), so its SVG rasterizes in the page's first frame instead of after an `onLayout` round trip in the
  middle of the slide.
- **The tapped item is the preview.** A card or row that opens a game or a profile goes through `useGameLink()` /
  `usePersonLink()` (`src/components/links.ts`): touch-down records the item (`writeGamePreview`,
  `writePersonPreview` in `packages/client/src/preview.ts`) and prefetches its query, the normal press navigates.
  Navigating on touch-down is never allowed in content that scrolls or swipes; the fixed bottom tab bar is the one
  exception and still commits at release (above). The destination draws its top block
  from the preview in the same geometry as the final page, so nothing moves when the full data arrives.
- **Missing data:** the skeleton is in the first frame, shaped like the final content (same header, tabs and card
  sizes, so nothing moves when it arrives); there is no delay before it, no minimum time on screen and no fade when
  the content replaces it (`revealPhase` in `packages/domain/src/loading.ts`: data → content, failure → error,
  otherwise skeleton). One primitive does it everywhere: `Reveal`, `useReveal` (with `hold()`) or `QueryState` in
  `src/ui/feedback.tsx`; lint forbids `SkeletonHold` in `areas/**` and `components/**`. Only a busy hint inside a
  control that keeps its old content (a search spinner) waits (`loaderStep`, `BUSY_HINT_DELAY_MS`). The skeleton is
  the page's own, never a second copy written for the loading state.
  Blocks may load in parts, as long as a later block never pushes an earlier visible one: reserve its space or put
  it below everything already shown.
- **Cached data paints final** as soon as the body mounts, with no skeleton (one query cache rule above).
- **Actions are optimistic:** vote, follow, favorite, add to a list or a vote, platforms, registros write the cache
  with `writeQuery`/`patchQuery` before the request, roll back and toast on failure. Only form submits, money,
  security and admin confirmations show a busy button.
- **Changing club** (app) goes to the club tab at the tap; `selectClub` sets `switchingClubId`, and `ClubPage` shows
  its skeleton only when the new club's cycles are not cached.

On the web the router decides when a tap commits. Next renders a dynamic route on the server, so without a
loading boundary the old page stays until the server answers (our `proxy.ts` checks the session first). Hence:

- **Every dynamic route has a `loading.tsx`, and it is a real skeleton**, never the page itself
  (`components/ui/route-skeletons.tsx`): at the tap the skeleton renders at once, the data fetch starts then, and the
  server's answer swaps in. Re-exporting the page mounted every page twice. A server page (it redirects or reads
  `searchParams`) keeps that in `page.tsx` and moves its body into a client screen (`NotificationsScreen`,
  `GotyScreen`, `StaffPostScreen`, `RetrospectiveExperience`). Revisits are instant through
  `experimental.staleTimes.dynamic`.
- **A folder with a page and child routes puts the page in a route group** (`jogos/[id]/(jogo)/`,
  `perfil/[id]/(perfil)/`, `c/[slug]/(clube)/`, `c/[slug]/encontros/(lista)/`): a prefetch stops at the first
  `loading.tsx`, so a `loading.tsx` beside the parent's page would become the fallback of every child route.
- **Static routes** (no dynamic segment, no `searchParams`) are prefetched whole; `/legal/[page]` is static through
  `generateStaticParams`.
- **The commit is instant once the route is prefetched**, so prefetch what the member can tap now and nothing else.
  `lib/link-prefetch.ts` holds the policy and `AppLink` applies it: a link is prefetched when at least half of it is on
  screen, after 300 ms if the page was just scrolled, and at once on touch, hover or focus. The query is dropped,
  because Next serves every query of a page from one prefetch, and a link to the open page is skipped.
  `<AppLink prefetch={false}>` (footers, legal pages) waits for the touch, and so does every content link with data
  saving or a 2G connection. A link that stays on screen past the cache lifetime is prefetched again when touched or
  when it comes back on screen. The tab bar, the rail and the public header use Next's own prefetch through
  `tabPrefetch`, because they stay mounted while the page changes.
  A programmatic `router.push` to a route nobody prefetched still waits for the server's first bytes, so prefetch its
  target when the control that leads there appears. `unstable_instant` and Cache Components are not used: they are not
  stable in Next 16.2 and would change caching for every route and API handler. Two alternatives were measured and
  dropped in December 2026: a fixed 300 ms wait on every link, and one link per route type first. Both made an early
  tap up to 300 ms slower.
- **Skeletons follow the app's rule:** `RouteSkeleton` and `DelayedSkeleton` (`components/ui/skeleton.tsx`) paint in
  the first frame, and `.ui-skeleton` pulses from its first frame; the content replaces them with no fade.
- **The phone tab bar prepares at touch-down too** (`useTabPress`, `components/use-tab-press.ts`, on the same
  `createTabPress`): the indicator jumps (`SlidingIndicator instant`) and the label lights at `pointerdown`, the route
  is prefetched, the click navigates; a hold that opens the menu or a finger that leaves cancels after 250 ms.
- **Hero images are fetched first:** the club cycle hero, its poster and the profile backdrop load eagerly with
  `fetchPriority="high"`. The game page hero still waits for the client fetch until the page is server-rendered.
- `tests/web/instant-navigation.test.ts` holds the server's answer for a club page, a server page and a game page and
  checks that the URL and the destination appear before it, and that a revisit paints with no skeleton. It runs on a
  production build (`tests/web/instant-navigation.config.ts`): `next dev` never prefetches.

The app pushes in the tap's own handler: `go()` (`src/lib/nav.ts`) resolves the path with React Navigation's link
builder and dispatches a `PUSH` on the root stack through the navigation container (`NavBridge`, mounted in the root
layout). Expo Router's `router.push` goes through a routing queue that processes it one render and one effect
later (60–90 ms on the emulator); anything the direct path cannot map (nested state, `replace`, a query on a main
tab) still goes through `router`. The slide waits only for the new page's first render, which is only its frame
(above), and `plugins/withQuickSlide.js` gives the slide a decelerating 250 ms curve instead of react-native-screens'
ease-in-out (which moved 15% in its first 50 ms), so the page visibly moves from its first frames. `goBack()` dispatches `GO_BACK` on the navigation container the same way, so Back does not wait for the queue either. A notification tap navigates at once too: the destination page shows
"not found" itself, so the bridge no longer checks that the game or profile exists before `go()`. A main tab mounts on its first visit and draws its skeleton
then; later switches are instant (`MainTabs`, "Navigation and caching").

### Why pages were slow to start (app)

Why a pushed page (game, profile, club pages, lists) felt slow to start, and the rules that keep it fast. Measured
on 10 Dec 2026; numbers and traces in `outputs/app-polimento-2026-12-10/entrada-paginas/`.

The native stack starts the slide only after the JS thread has rendered and committed the whole new page and the
UI thread has drawn its first frame. Three things made that long; cover images and virtualization were not among
them at the time (expo-image decodes on Glide's own threads, after the slide had started, and the catalog's
`t_cover_big` covers are already small; the game and profile pages hold about 30 and 50 texts). Lists were
virtualized afterwards for other reasons (see Lists).

1. **Every mounted tab re-rendered on every push, Back and tab switch.** `ThemeSection` (Ilha Pacífica's
   per-section tokens) followed the current path from above the stack, so each navigation changed it and every
   themed component of every mounted tab re-rendered before the new page started: 104–160 themed components per
   navigation, 25–80 ms of JS on the emulator.
2. **Art rasterized in the first frame.** On Android react-native-svg draws each `Svg` into a bitmap on the UI
   thread the first time it is drawn, then uploads it as a texture. The profile cover (masks, Gaussian blur, colour
   matrices) froze the first frame of the profile for 290–360 ms on the emulator, and the slide waited for it.
3. **The whole page was built before the slide**, including sections below the fold (gallery, credits, mugshots,
   club relations, the profile's diary and lists).

Rules:

- **A page owns its theme section.** `stackPage` gives each stack page the section of its own route
  (`sectionOfRoute` in `src/shell/sections.ts`), `MainTabs` gives each main tab its own, and only the tab bar follows
  the path (`SectionScope`). Never put a context whose value follows the current path above the stack: everything
  mounted under it re-renders on every navigation.
- **The first frame is what the slide shows:** hero, title, main actions, and short text right under them.
  Sections below the fold and heavy art go in `AfterEntry` (`src/ui/page-entry.tsx`). It mounts them when the
  native transition ends (`transitionEnd` with `closing: false`, from react-native-screens' `onAppear`; 0.9 s
  fallback), with no fade. Several `AfterEntry` blocks on one page mount one per frame, in tree order (the
  page's `PageStages` queue), so a long page splits its tail into chunks and no single frame builds all of it.
  `usePageEntered()` gives the same signal to logic. Main tabs, sheets and anything
  outside a stack page are always entered. `InteractionManager` no longer exists in React Native 0.88: use the
  transition events.
- **No full-width SVG art with masks, filters or embedded images in a page's first frame.** Small `Paint` gradients
  on buttons and cards are fine; a cover, backdrop or scene goes in `AfterEntry` or, better, is rasterized once and
  shown as an image. Not the theme pattern behind every page: a repeating `Image` (`resizeMode="repeat"`) was
  tried for it and dropped, because Android builds a full-screen bitmap per page off the main thread, so the
  pattern appeared after the slide (and in a release build not at all).
- **Every data list is virtualized** (the Lists row in "Decisions"): a page never mounts hundreds of rows before
  the slide, and a list outside FlashList is bounded by lint (`bounded-lists`).
- **Measure a push before and after with the probe and a Perfetto trace**, never by feel on the emulator.

Still open: the profile cover still costs a 275–340 ms frame on the emulator right after the page arrives (next:
rasterize it once and cache it per profile, or drop the blur on Android); opening a profile with its own theme re-themes the whole app
(`usePaintTheme`), not measured because the demo has no profile themes.

## Uniwind spike (December 2026)

- Per-theme colours, radii and font families through `@variant <theme>` work, and `Uniwind.setTheme` from MMKV at
  module load paints the stored theme in the first frame.
- Uniwind always registers `light` and `dark` and logs an error unless they declare the same variables as the other
  themes: the theme CSS defines both (aliases of a dark and a light theme). It is a log, not a failure.
- A gradient kept in a CSS variable comes back without its `linear-gradient(` wrapper, and radial gradients are dropped.
  The kit therefore draws every theme gradient from the generated `paints` data with `Paint` (`src/ui/paint.tsx`).
- An arbitrary `calc()` radius class is unreliable: read the token with `useRadius()` and compute in style.

## Pitfalls already paid (Simple Life, same SDK)

- React Compiler: a hook not named `useX` gets memoized and breaks; inside a worklet a capture-free arrow
  (`.map(v => v.x)`) is hoisted out and crashes: use `for`. Never read the clock or a store while rendering. Keep the
  compiler off for `packages/*`.
- `style={{ color: undefined }}` erases the class colour; a class passed to a component does not override one of the
  same kind it already sets: add a prop.
- `toLocaleDateString` builds a Java formatter per call on Android: cache formatters.
- Android floors `snapToInterval` to whole pixels: row heights and page widths must be exact.
- Each native piece that hosts gestures (sheet, top layer) needs its own `GestureHandlerRootView` of its own size.
- A rounded `View` whose background appears and disappears needs `collapsable={false}`.
- Never edit the generated `android/` or `ios/` folders; native changes go through config plugins. A leftover
  `android/` from a release build turns the next dev build into a production one: prebuild again.
- Gesture Handler 3: gestures are hooks (`usePanGesture`, `useTapGesture`, `useCompetingGestures`); the `Touchable`
  switch is `disabled`, not `enabled`. Reanimated 4 timing configs are objects (`{ duration, easing }`).
- RN 0.88 refs are `useRef<ComponentRef<typeof View>>`. The compiler lint refuses `ref.current = …` while rendering and
  `.ref` read from an object returned by a hook: write refs in `useLayoutEffect`, destructure hook results.
- `expo export` of both platforms at once runs out of memory beside other builds: export one platform at a time with
  `--max-workers 2`.
- Metro's `rem` is 17 px here: a JS size written as 44 for `h-11` is 46.75 on screen and clips the last row of a
  calendar or list. Compute with `REM` from `@/theme`.
- Yoga stretches the `grow` children of a row that shrinks to its content to the width it is offered: a `Segmented`
  in a `ListRow` pushed the title off screen. Give such controls explicit widths.
- Android ellipsizes single-line text in a box measured to its exact width (sub-pixel rounding): size with
  `Math.ceil(width) + 1`, and reserve the bold width with a hidden zero-height copy when the weight changes.
- TrueSheet scrolls only the caret line above the keyboard: a multiline field stayed mostly hidden until the sheet
  passed `scrollableOptions.keyboardScrollOffset` (6 rem).
- agent-device installs its own input method, which never draws a keyboard. To check keyboard behaviour, switch to
  Gboard (`adb shell ime set com.google.android.inputmethod.latin/com.android.inputmethod.latin.LatinIME`); every
  `agent-device open` switches back.
- Editing a module the root imports (overlays, controls, sheet, theme) reloads the whole app to `/entrar`; demo mode
  is not persisted, so enter it again.
- react-native-svg keeps a `ClipPath` or gradient by its id: when a theme change gives the same id a new outline (the
  button radius from 8 to 999), the old clip stays. `Paint` keys its `Svg` and ids by a hash of the outline and paint.
- RN draws an `inset` `boxShadow` as part of the view's background, under its children: a paint drawn as a child
  covers it. Put inset shadows on an overlay view after the paint and before the content.
- An outer `boxShadow` still shows on a view with `overflow: hidden` (the Deluxe card ring), so cards keep clipping
  their rows.
- Behaviour that depends on the phone maker (audio, system settings) is checked on the real phone; the emulator runs
  stock Android and hides it.
