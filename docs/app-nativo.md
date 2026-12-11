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

## Differences on purpose

| Feature | Web | App | Why |
| --- | --- | --- | --- |
| Sheets, page stack, Back, keyboard, in-page tabs | imitated in DOM/CSS | system mechanisms | principle 3 |
| Offline notes queue | none | durable queue with conflict UI (`formal-verify-pending-notes-mobile`) | the phone loses connection |
| Push | Web Push | native push | platform |
| Buying club premium | checkout in the page | Only the sideloaded Android APK (`EXPO_PUBLIC_DISTRIBUTION` unset or `apk`) sells premium, opening the checkout in the browser. Play builds (`play`) and every iOS build show only the plan state as "Plano do clube": no offers, prices, purchase history, renewal prompts or pointers to paying on the site | store rules on digital goods and on steering to outside payment |
| Date and time of a meeting | calendar popover and a typed time | kit calendar and a typed time | no native time picker in the app yet |
| Full-screen photo viewer over a screen | lightbox in the page | RN `Modal` (`PhotoViewer` in `src/areas/games/ImageViewer.tsx`) hosting the shared `ImageViewer` | the viewer must cover the status bar and tab bar and close in place without a route; kit sheets and overlays keep the chrome. Everything else uses the kit |
| Picked images (avatar, club photo, custom cover, note image) | canvas resize to WebP (JPEG where the browser has no WebP); every stored picture is re-encoded, an unreadable one is refused; PNG, JPEG, WebP sources | the same steps (`packages/domain/src/image-encoding.ts`) on the device with `expo-image-manipulator` (`src/components/image-encode.ts`), always WebP; also accepts HEIC/HEIF sources (Android's photo picker returns them) and refuses a result that still carries EXIF or XMP (`mediaImageLabels.keptMetadata`); temporary files are deleted | a phone photo carries its location in EXIF; browsers cannot decode HEIC. GIF notes are stored unchanged on both |
| Retrospective card | "Baixar imagem" (PNG drawn on a canvas, 1080 × 1350) and "Compartilhar" (the PNG and the summary text) | "Compartilhar" captures the card shown on screen as a 1080 × 1350 PNG (`react-native-view-shot`) and opens the system share sheet (`expo-sharing`), which saves or sends it; the summary text and link are shared only when the capture fails | saving to the gallery would need `expo-media-library`; the share sheet carries a file, not text |

## Decisions

The rebuild of the app UI (December 2026; it replaced the first app in `apps/mobile` on 10 December, see
`docs/mobile-migration.md`) adopts the stack below; the reasons and rejected options are kept here so a
later change does not undo them by accident. A new library: check Expo SDK 58 / RN 0.88 / Fabric support, record the
reason here, and remove the one it replaces.

| Concern | Choice | Why | Rejected |
| --- | --- | --- | --- |
| Navigation | Expo Router, one native stack (`react-native-screens`) over the tabs; same paths as the web | Inner pages cover the tab bar; the page below stays alive with its scroll; gesture and transition are the system's | One stack per tab |
| Main tabs | A pager changed only by tapping the bar (`swipeEnabled: false`): Expo Router `TopTabs` (`expo-router/js-top-tabs`) on `react-native-tab-view` 4 and `react-native-pager-view` 10, lazy tabs warmed one by one after the current one settles, the bar answering at the press (see "Navigation and caching") | The owner does not want a sideways swipe to change the main tabs; a tap still slides to the neighbour with the page already drawn | Swiping between main tabs (tried, the owner disliked it); JS bottom tabs with `animation: 'none'` (the page "teleported"); a custom navigator on pager-view (the library already does it) |
| Back | `BackHandler` + stack; the topmost layer (menu, sheet, page) closes first | Android convention | Predictive back while RN 0.88 only receives it on Android 16+ |
| Sheets | `@lodev09/react-native-true-sheet` | System sheet: drag, detents and inner scroll in one gesture; footer rides the keyboard | RN `Modal` with a hand-made drag; `@gorhom/bottom-sheet` |
| Menus, confirms, toasts | Own layer above sheets | Our look, above any sheet, without stealing focus | RN `Modal` (new window: closes the keyboard, swaps system bars) |
| Keyboard | `react-native-keyboard-controller` | Follows the system animation; lifts only a covered field | `KeyboardAvoidingView`, `keyboardDidShow` animations |
| In-page tabs | `react-native-pager-view` 10 as `AnimatedPagerView`, its `onPageScroll` read by a Reanimated worklet (`usePagerPosition` in `src/ui/pager.tsx`, the pattern in pager-view's README); `Segmented` draws the indicator and lit label from that position on the UI thread | The finger drags real content, and the indicator follows the page offset in the same frame without waiting for React | Hand-made pagers; an indicator moved by `onPageSelected` and React state (40–400 ms late on the emulator, and wrong for 150–300 ms during fast swipes) |
| Touch | Gesture Handler `Touchable` | Response does not wait for JS | `Pressable` |
| Lists | FlashList 2 | Recycles and measures itself | `FlatList` |
| Reorder | `react-native-sortables` | Off the JS thread, auto-scroll | — |
| Animation | Reanimated 4 with the web's motion tokens | UI thread; respects reduced motion | `Animated`, `PanResponder` |
| Animated props on Android | Reanimated static flag `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` (`apps/mobile/package.json`, needs a native rebuild) | `transform` and `opacity` reach the native view without a shadow-tree commit per frame; Reanimated's documented fix for Fabric animation cost (`docs/animacoes.md`) | Per-frame commits of every animated view |
| Quick-voting deck | React Native Skia 2.14 (`@shopify/react-native-skia`, needs a native rebuild): each card is captured once into two images (`react-native-view-shot` raw pixels to a temporary file → `Skia.Image.MakeImage`, one image per JS idle callback, only while the tab is not scrolling) and the whole deck, entrance and stack, is one canvas whose picture is recorded on the UI thread from the card motions; foil is cached Skia shaders with paint blend modes (`apps/mobile/src/areas/voting/deck/`) | The swipe redrew five to nine `mixBlendMode` foil views per frame (one offscreen layer each); in the canvas a frame is a few image draws and shader fills, with no layers, views or React (`docs/animacoes.md`) | Card views with hardware textures (textures redrawn whenever the foil moved); Skia `makeImageFromView` (cheaper on the JS thread, but skips `filter` and `mixBlendMode`: framed cards and the back changed) |
| Styling | Uniwind (Tailwind 4) with the web's token names | Web class names mean the same; theme switches without re-render, right at first frame | StyleSheet + a hand-kept palette |
| Themes | One source in `packages/domain/src/theme-tokens.ts`; `npm run themes:generate` writes the web's `themes.generated.css` and the app's `src/theme/themes.generated.css` (one Uniwind `@variant` per theme id, colours resolved, `light` = Retro Tech and `dark` = Clube Neon, `--button-fill` = the button's linear body gradient), `theme-shapes.generated.ts` (radii, fonts, shadows, pattern, scene, Ilha Pacífica's section colours, and every gradient as `paints` data for `react-native-svg`) and `theme-ids.generated.json` (Metro `extraThemes`); `Uniwind.setTheme(<theme id>)` | Identical values, no drift; same `--color-*` names, so `bg-bg-2` means the same on both | Hand-kept copies per app |
| Fonts | Bundled in the app, the same families as the web: Geist, Geist Mono, Nunito, Fredoka, Gelasio (Deluxe, for Georgia) and Domitian (Bosque Luminoso, for Palatino), TTF + licence in `apps/mobile/assets/fonts/`, family names and weights in `themeFontFamilies` | Present at first frame, same letters; Android has no Georgia or Palatino, so the web uses the same open substitutes | System fonts; Georgia/Palatino on the web only |
| Icons | Lucide on both | Same names, same drawing | Ionicons in the app |
| Device prefs | MMKV | Synchronous: theme before first paint | AsyncStorage for prefs |
| Data | `packages/data` `DataClient` + shared query hooks | One rule for both | Supabase calls from screens |
| Query cache | `createQueryClient()` in `packages/client` (fresh 1 min, kept 30 min), used by the app and the web. The signed-in member's cache is persisted by key head with TanStack's `query-async-storage-persister`, written every 10 s at most and when the app goes to the background or the tab is hidden: to MMKV in the cache directory in the app, to sessionStorage on the web; sign-out and account switch drop it | A visited screen paints at once, also after a restart, a reload or a club switch; TanStack's persister handles restore, buster and storage-full retries; the write schedule is ours because TanStack's subscriber dehydrates on every cache event | No cache between screens (every page waited for the network); a hand-written dehydrate to MMKV; `persistQueryClientSubscribe`; the web's own `useStaleQuery` cache |
| Builds | Local Gradle/Xcode, serialized; no EAS or Expo cloud | No queue; reproducible | EAS cloud builds |
| Versions | Expo SDK 58.1, RN 0.88.1, React 19.3.0 (pinned for web and app in the root `overrides`), Uniwind 1.14, Gesture Handler 3.3 (hook API), Reanimated 4.7, TrueSheet 4.2, FlashList 2.3, pager-view 10, keyboard-controller 1.22, MMKV 4.3 | One React for the whole workspace: `expo-doctor` passes with no allow-list | A doctor allow-list for two Reacts (removed with `scripts/mobile-dependency-gate.mjs`) |
| Hold menus | Own wheel and list layers (`src/ui/hold-wheel.tsx`, `hold-list.tsx`), the web's geometry and constants, one pan gesture with `activateAfterLongPress` | Same look and drag-to-pick as the web; works under the finger without lifting | System context menu (other look, no wheel) |
| Tab bar | Drawn once at the root, shown where the web shows it (`showsPhoneTabBar` in `packages/domain/src/sections.ts`) | The web keeps the bar on game, list and profile pages too | Router tab bar (hidden on every pushed page) |
| Theme | Device preference in MMKV (`clube-do-jogo:theme`), a profile page paints its owner's theme while open; set before first paint | Same rule as the web; no account or club theme exists there | Theme stored on the account |
| Shared hooks | `packages/client`: session context, query keys, data hooks and mutations (optimistic writes through `writeQuery`/`patchQuery`, invalidations) for the app and the web | One rule and one set of keys for both, without React Native | Copies inside each app |
| Dev data | No `EXPO_PUBLIC_SUPABASE_*` in a dev build → demo mode | A dev build never reaches production data | Dev builds pointed at production |
| Pickers and anchored panels | One popover layer in the top layer (`showPopover` in `overlayStore.ts`, `Popover`, `Select`, `DatePicker`, `TitleMenu`) with the web's look; it measures its content, flips above the anchor when there is no room below and scrolls when taller than the room | Same look as the web's popovers, above sheets, closes on Back | Android's spinner and date dialogs (other look, a new window that closes the sheet's keyboard) |
| Calendar | Days, months and weeks computed in `packages/domain/src/calendar.ts`; month change by swipe on the UI thread | Same weeks (Monday first) and labels as the web | A calendar library |
| Theme backdrop | Drawn per stack page by the root `screenLayout` (`stackPage` in `src/shell/PageFrame.tsx` → `ThemeBackdrop`): background colour, the theme's tiled pattern (`theme-patterns.generated.ts`, SVG `<pattern>` via `SvgXml`), `theme-ambient`, and the scene of Bosque Luminoso and Fogueira Cósmica (`src/shell/scenes.tsx`); page frames (`Screen`, `ScreenList`, `TabScreen`, tab scenes) are transparent. Scene animation runs only on the focused page and stops under reduced motion (system or the app preference) | Each page stays opaque, so the native push shows no page through another; the art is identical on every page | One backdrop behind a transparent stack (the page below shows through during every push and pop) |
| Gradients and shadows | Paints are data (`themeShapes[id].paints`, parsed by the generator) drawn by `Paint` (react-native-svg); CSS shadows go to RN `boxShadow` after `nativeShadow` (colours to hex, `inset` split onto an overlay between the paint and the content); button looks per variant (`themeShapes[id].buttons`: stripes, soft fill, step shadows, press depth) come from the same helpers that write the web's hooks | One renderer for buttons, medals, cards, the tab indicator and scenes; repeating and radial gradients work | `experimental_backgroundImage` (Uniwind unwraps it and drops radial ones) |
| Discard guard | `useDiscardGuard(value)` inside a `Sheet`, like the web's; the sheet stops being dismissible while a part is dirty and asks on Back, drag and Cancelar | The web's rule: only what the member typed asks | A `dirty` flag computed by each form |
| Image resizing | `expo-image-manipulator`: load bounded to the largest step, crop, resize, WebP, quality steps from the shared rule | Native decode and encode, no web page in the app; re-encoding drops EXIF | A hidden WebView canvas (removed) |
| Social login | `expo-web-browser` `openAuthSessionAsync` (ASWebAuthenticationSession on iOS, Custom Tabs on Android); the returned callback goes to `/auth/callback`, the one PKCE exchange; while a session is open `+native-intent` hands the same deep link to the session instead of the router (`src/areas/auth/auth-session.ts`). Hermes has no WebCrypto, so `src/platform/web-crypto.ts` gives supabase-js `crypto.subtle.digest` and `getRandomValues` from `expo-crypto` before the client exists: PKCE uses S256, not `plain` | System sign-in sheet that returns to the app; one consumer per code | `Linking.openURL` to the external browser |
| Loading placeholders | Kit `Skeleton`, `DelayedSkeleton`, `QueryState` on Reanimated; timings and the delay/minimum rule (`loaderStep`, 400 ms before showing, 500 ms minimum) in `packages/domain/src/loading.ts`, shared with the web's `useDelayedFlag` | The web's look is a plain opacity pulse, no shimmer; the delay/minimum rule is ours and no skeleton library carries it | `moti/skeleton`, `react-native-reanimated-skeleton` (gradient shimmer, extra dependency, no delay rule) |
| Game covers | Kit `Poster` and `GameCover` draw every cover through one `CoverArt`: expo-image, and covers wider than 0.82 (`shouldContain` in `packages/domain/src/catalog-cover.ts`, the web's rule) get the web's contained stage with reflections in react-native-svg; measured ratios are cached so a list never shows the cropped cover first | Same treatment as the web's `GameCover` on every screen | Cropping non-vertical covers like vertical ones |
| Card image | `react-native-view-shot` captures the on-screen card; `expo-sharing` shares the file | The image is what the member sees | Redrawing the web's canvas in the app |
| URL | Expo's built-in `URL`/`URLSearchParams` (SDK 58 winter runtime) | Already global | `react-native-url-polyfill` |
| Haptics | `expo-haptics` through `src/ui/haptics.ts`; Android uses `performAndroidHapticsAsync`, with an older constant where the API level lacks one | The system's haptic constants and the member's touch-feedback setting | Vibrator-based calls on Android |
| Web toasts | `sonner` (`toast.custom`, one visible toast) with our classes and `styles/toast.css` for placement | Swipe, timers and live region from a library | A hand-made toast |
| Web sheets | Base UI `Drawer` (`@base-ui/react` 1.9) under `Sheet` / `SheetFrame` in `components/ui/sheet.tsx`; our CSS animates its `data-starting-style` / `data-ending-style`; Back and Esc stay on `useBackDismiss` (the topmost sheet takes Esc before the layers under it); a Radix modal that opens sheets hosts them in its own DOM (`SheetHost`) | Spike at 390 px (10 Dec): drag to dismiss with velocity, inner scroll handing off to the drag at the top, horizontal rows keeping their gesture, a Radix menu and `Confirm` inside, typing, Esc, focus trap and Android `CloseWatcher` all passed; it is a full modal dialog (role, focus trap, scroll lock, outside press with `cancel()`, so `keepOpenOnToast` works) and a refused close (discard guard) springs back | `react-modal-sheet` 5.7: no dialog role, focus trap or Esc, so it needs Radix Dialog around it; in the spike that pairing crashed inside a Radix portal and, rendered inline, lost the menu item tap, the `Confirm` tap, typing and Esc. `vaul`: unmaintained. Our own drag physics (`sheet-motion.ts`, removed) |
| Web in-page tabs | `embla-carousel-react` 8.6 under `TabPanel` (`components/ui/tab-swipe.tsx`); the panel takes `(tab) => content`, the neighbours mount at the first touch, the viewport takes the active panel's height, and the `TabBar` indicator follows the drag | The web counterpart of the app's pager-view: the finger drags real content, momentum and snap come from a maintained engine; scroll per tab stays ours (`tabScrollTarget`) | CSS scroll-snap (panels of different heights inside one page scroll), `swiper` (heavier), `keen-slider` (unmaintained), our own spring solver (removed) |
| Web emoji picker | `frimousse`, data from `emojibase-data` served by `app/emojibase` (the CSP only allows our origin), in Portuguese | Unstyled, small, follows every theme | `emoji-picker-react` (large, own look); the library's default CDN |
| Web image viewer | `yet-another-react-lightbox` 3.33 with its Zoom plugin, inside our Radix `Dialog` (`components/image-viewer.tsx`); counter, caption, per-image action and thumbnail strip are our controls; `useBackDismiss` closes it with Back | Spike (Dec 2026) at 390 px and desktop: both candidates passed pinch, double tap, swipe, pull down to close, keyboard and focus return. YARL is React-controlled (the `?image=` URL state drives it), needs no image sizes, marks the dialog modal, honours reduced motion and ships monthly. Cost: it opens with a fade, not by flying from the thumbnail | `photoswipe` 5.4 (best opening zoom, but every image needs width and height up front, its UI is DOM outside React, no `aria-modal`, last release May 2024); the hand-made viewer (about 840 lines of gesture physics) |
| Web drag-to-reorder | `@dnd-kit/core` 6.3 + `@dnd-kit/sortable` 10 (`components/ui/sortable.tsx`: `SortableList`, `SortableItem`, `Grip`): mouse after 4 px, touch after a 180 ms press (a flick on the grip still scrolls), auto-scroll, keyboard (↑ ↓ on a grip moves at once; Space picks up, arrows carry, Space drops, Esc cancels), announcements in Portuguese (`sortLabels`); one save per drop | Frozen, complete API with sensors, auto-scroll and screen-reader support. Move to `@dnd-kit/react` when it reaches 1.0 | `@dnd-kit/react` 0.x; `@atlaskit/pragmatic-drag-and-drop` (HTML5 drag, weak on touch); motion `Reorder` (no auto-scroll); the hand-made `useSortable` |

## Navigation and caching

What makes the app feel fast between screens. Measured on the emulator with `EXPO_PUBLIC_NAV_PERF=1` (see
"Measuring" below); numbers and method in `outputs/app-polimento-2026-12-10/navegacao/`, and for tabs in
`outputs/app-abas-sem-atraso-2026-12-11/`.

- **Main tabs are pages of a pager.** `(tabs)/_layout.tsx` renders `TabPages` (`src/shell/TabPages.tsx`): Expo
  Router's `TopTabs` (`expo-router/js-top-tabs`, React Navigation's material top tabs) on `react-native-tab-view`
  and `react-native-pager-view`, with our own bottom bar drawn at the root (`tabBar={() => null}`). Main tabs change
  by tap, never by swipe (`swipeEnabled: false`): a tap on the bar slides the pager to a neighbouring tab and jumps
  straight to a tab further away (`setPageWithoutAnimation` through `animationEnabled: false`), so no page in between
  flashes past, like Instagram. A tap from a pushed page (game, profile) switches without sliding under the page that
  closes (`slidesBetween` in `src/shell/tab-pager.ts`). The bar answers the tap itself: `TabBar` springs its
  indicator and lights the tapped tab at the press, then calls `go()` from an effect, so the bar never waits for the
  navigation to commit.
- **Inner pagers swipe.** A pager inside a tab page (`TabScreen`, `PageTabs`) or a horizontal list keeps the finger,
  also at its first or last page. No inner `TabScreen` pager swipes while a hold menu, popover, alert or sheet is
  open (`useAnyLayerOpen`): the finger belongs to that layer.
- **An inner pager's tabs follow the page, not React.** Every inner pager (`TabScreen`, `PageTabs`, Buscar's
  `JogosPage`) is an `AnimatedPagerView` with `usePagerPosition`, and its `Segmented` gets that `position`: the
  indicator sits at `thumbOffset(position)` and a label lights when `pageAt(position)` reaches it, i.e. at the
  halfway point of a swipe (`src/ui/pager-position.ts`), all on the UI thread. A tap on a segment calls
  `setPage` at once; the page state (`onChange`, filters) changes inside `startTransition`, so rendering the new
  page never delays the slide. The pager follows a changed index in `useLayoutEffect` against a `target` ref, so a
  stale index from an earlier swipe never pulls it back. Never move an indicator from `onPageSelected` or React
  state. A `Segmented` with no pager keeps its own spring.
- **Mounting.** Tabs are lazy (`lazy: true`): a tab is mounted the first time it is shown or when it is prepared.
  Once the tab on screen has settled (0.7 s, then an idle callback), `useWarmTabs` prefetches the nearest tab not
  yet mounted (`router.prefetch`, `nextTabToWarm`: right before left), and repeats after each mount until every
  tab is mounted, so the page a tap opens is already drawn. One at a time: mounting every tab at once blocked the JS
  thread for up to 0.4 s per tab right after sign-in. Every tab, not only neighbours: Buscar tapped from Início
  before it was mounted started moving 280–350 ms after the bar, against 100–170 ms once mounted (emulator, 11 Dec).
  Visited tabs stay mounted for the session, and so do visited pages of a `TabScreen`. Pushed pages are the native stack's: the page below stays mounted with its scroll.
- **One query cache rule.** `createQueryClient()` in `packages/client/src/query-cache.ts`: data is fresh for
  1 minute (`QUERY_TIMES.staleTime`) and kept for 30 minutes after its last screen closes (`gcTime`). A screen
  always paints cached data at once and revalidates in the background (`QueryState` renders `data` whenever there
  is any); hooks set a longer `staleTime` only for data that changes slowly. Never gate a screen on `isFetching`.
- **Persisted cache.** The signed-in member's queries are saved to MMKV (`clube-do-jogo.queries`, key per user)
  in the OS cache directory, which Android Auto Backup and iCloud skip and the OS may empty: it is a cache. TanStack's
  persister and `persistQueryClientRestore` read and write it; `persistQueries` schedules the writes itself: at most
  one every 10 s while queries change, and at once when the app leaves the foreground (`flush`). TanStack's own
  subscriber dehydrates the whole cache on every cache event, which costs JS time on every fetch. Restore runs when
  the session starts and after a club switch. Query keys carry the session epoch, so `rescope` rewrites the epoch,
  drops entries of anyone else and marks every restored query invalidated: it paints at once and always refetches
  when a screen mounts it. Only plain JSON data under the heads in `PERSISTED_HEADS` is written: no account
  sessions, invites, billing, search, nor data that depends on the club without the club in its key (`discovery`).
  The buster is the native version, build and update id (`src/boot/query-storage.ts`) plus
  `PERSISTED_CACHE.version`: bump the version when a persisted query changes its data shape. Entries older than
  3 days are discarded. Demo mode is never persisted.
- **Who may stay on disk.** `createQueryCacheKeeper` owns the lifecycle and `src/boot/app-provider.tsx` calls it:
  `drop` (sign-in, club switch, demo) stops persisting before it clears memory, or the cleared cache would be
  saved over the stored one; `forget` stops persisting and deletes every stored copy whenever no member is signed
  in by any path (sign-out, before its network calls; an expired or revoked session; MFA pending; no Supabase);
  `start` for a member deletes every other member's copy. Once stopped, a write already scheduled never reaches
  the disk.

Still open: a main tab's slide starts only after Expo Router's routing queue and tab-view's `PagerViewAdapter`
effect have run (35–125 ms of JS on the emulator after the tap; the bar already moved); `VotingTab` re-renders on
every focus change of the club tab (`useIsFocused`).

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
phone. Tabs out of focus are not frozen.

## Page entry

### Respond at the tap

One rule for both apps, for every tap: a page, a main tab, an in-page tab or segment, a filter, "Ver tudo", a sheet
or an action. Banking apps and Instagram are the reference.

- **The tap commits.** The destination appears at once: its header and chrome, and the page in its final layout.
  Nothing waits for data before it changes: no `await` before `go()` / `router.push`, no fetch before a sheet opens,
  no request before a tab switches. The previous page never stays on screen while the next one loads.
- **Missing data:** the content area is reserved and stays blank for the first 400 ms, then shows a skeleton shaped
  like the final content (same header, tabs and card sizes, so nothing moves when it arrives), which then stays at
  least 500 ms (`loaderStep` in `packages/domain/src/loading.ts`). The skeleton is the page's own (`QueryState`,
  `DelayedSkeleton`), never a second copy written for the loading state.
- **Cached data paints final** on the first frame, with no skeleton (one query cache rule above).
- **Actions are optimistic:** vote, follow, favorite, add to a list or a vote, platforms, registros write the cache
  with `writeQuery`/`patchQuery` before the request, roll back and toast on failure. Only form submits, money,
  security and admin confirmations show a busy button.
- **Changing club** (app) goes to the club tab at the tap; `selectClub` sets `switchingClubId` and `ClubPage` shows
  its skeleton until the new club's session loads.

On the web the router decides when a tap commits. Next renders a dynamic route on the server, so without a
loading boundary the old page stays until the server answers (our `proxy.ts` checks the session first). Hence:

- **Every dynamic route has a `loading.tsx`, and the page is its own fallback.** Pages read only client state
  (`useParams`, query hooks), so `loading.tsx` is `export { default } from "./page"`: at the tap the page renders from
  the client caches with its own skeleton, the data fetch starts then, and the server's answer swaps in the same tree.
  A server page (it redirects or reads `searchParams`) keeps that in `page.tsx` and moves its body into a client screen
  that both files render (`NotificationsScreen`, `GotyScreen`, `StaffPostScreen`, `RetrospectiveExperience`).
- **A folder with a page and child routes puts the page in a route group** (`jogos/[id]/(jogo)/`,
  `perfil/[id]/(perfil)/`, `c/[slug]/(clube)/`, `c/[slug]/encontros/(lista)/`): a prefetch stops at the first
  `loading.tsx`, so a `loading.tsx` beside the parent's page would become the fallback of every child route.
- **Static routes** (no dynamic segment, no `searchParams`) are prefetched whole; `/legal/[page]` is static through
  `generateStaticParams`.
- **The commit is instant once the route is prefetched**: in production `<Link>` prefetches when it enters the
  viewport and on touch start, `AppShell` prefetches the sections and the club switcher its clubs. A programmatic
  `router.push` to a route nobody prefetched still waits for the server's first bytes, so prefetch its target when
  the control that leads there appears. `unstable_instant` and Cache Components are not used: they are not stable
  in Next 16.2 and would change caching for every route and API handler.
- **A remount keeps a visible skeleton visible:** `useDelayedFlag` starts shown when a skeleton is already on screen
  at the same path, so the fallback-to-page swap never blinks it off and on.
- `tests/web/instant-navigation.test.ts` holds the server's answer for a club page, a server page and a game page and
  checks that the URL and the destination appear before it, and that a revisit paints with no skeleton. It runs on a
  production build (`tests/web/instant-navigation.config.ts`): `next dev` never prefetches.

The app's native stack pushes synchronously (`go()` in `src/lib/nav.ts`); the slide waits only for the new page's
first render, which the rules below keep short. Main tabs are prepared in the background one by one ("Mounting"
above); a tap on a tab not yet prepared mounts it then and draws its skeleton (`TabPages`, `lazy: true`).

### Why pages were slow to start (app)

Why a pushed page (game, profile, club pages, lists) felt slow to start, and the rules that keep it fast. Measured
on 10 Dec 2026; numbers and traces in `outputs/app-polimento-2026-12-10/entrada-paginas/`.

The native stack starts the slide only after the JS thread has rendered and committed the whole new page and the
UI thread has drawn its first frame. Three things made that long; cover images and virtualization were not among
them (expo-image decodes on Glide's own threads, after the slide had started, and the catalog's `t_cover_big`
covers are already small; the game and profile pages hold about 30 and 50 texts).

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
  (`sectionOfRoute` in `src/shell/sections.ts`), `TabPages` gives each main tab its own, and only the tab bar follows
  the path (`SectionScope`). Never put a context whose value follows the current path above the stack: everything
  mounted under it re-renders on every navigation.
- **The first frame is what the slide shows:** hero, title, main actions, and short text right under them.
  Sections below the fold and heavy art go in `AfterEntry` (`src/ui/page-entry.tsx`). It mounts them when the
  native transition ends (`transitionEnd` with `closing: false`, from react-native-screens' `onAppear`; 0.9 s
  fallback) and fades them in. `usePageEntered()` gives the same signal to logic. Main tabs, sheets and anything
  outside a stack page are always entered. `InteractionManager` no longer exists in React Native 0.88: use the
  transition events.
- **No full-width SVG art with masks, filters or embedded images in a page's first frame.** Small `Paint` gradients
  on buttons and cards are fine; a cover, backdrop or scene goes in `AfterEntry` or, better, is rasterized once and
  shown as an image.
- **Long lists that are not virtualized reveal progressively:** `useRevealCount(total)` gives the first 12 at once
  and 16 more per idle callback after entry (`GameCollection`). A list that can reach hundreds of rows belongs in
  FlashList (`ScreenList`).
- **Measure a push before and after with the probe and a Perfetto trace**, never by feel on the emulator.

Still open: the profile cover still costs a 275–340 ms frame on the emulator right after the page arrives (next:
rasterize it once and cache it per profile, or drop the blur on Android); the `Contained` cover in
`ui/game-cover.tsx` has the same SVG cost; opening a profile with its own theme re-themes the whole app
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
