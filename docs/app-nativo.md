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
   that stack and slide, Back closing the topmost layer, the keyboard pushing a field into view, swiping between tabs,
   remembering scroll, pull to refresh, `navigator.vibrate`. In the app these are the system's job (or a maintained
   native library's). Porting the web's imitation to the app is adapting an adaptation of the app itself; it is what
   makes a native app feel janky.
4. **Product interactions are not imitations.** The hold wheel on game cards and tabs, the quick-voting card deck
   (deal, flip, swipe), the card art, theme scenes and celebrations are part of the product's identity. The app has
   all of them, with the same look and behaviour, built natively (Gesture Handler + Reanimated on the UI thread,
   haptics) rather than with the web's DOM tricks.
5. **Look up in this order** for any interaction: a kit component (`apps/mobile/src/ui`) → a system mechanism via
   Expo or a maintained Fabric library → Reanimated + Gesture Handler. JavaScript on every frame, never.
6. **Smooth first.** Nothing animates while what it shows is still loading: images, fonts and code an animation needs
   are prefetched and decoded before it starts (on entering the screen or on press-in), with a loading state if they
   are not ready. Check animations in a release build on a device, not only in dev.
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

## Differences on purpose

| Feature | Web | App | Why |
| --- | --- | --- | --- |
| Sheets, page stack, Back, keyboard, in-page tabs | imitated in DOM/CSS | system mechanisms | principle 3 |
| Offline notes queue | none | durable queue with conflict UI (`formal-verify-pending-notes-mobile`) | the phone loses connection |
| Push | Web Push | native push | platform |

## Decisions

The rebuild of the app UI (December 2026) adopts the stack below; the reasons and rejected options are kept here so a
later change does not undo them by accident. A new library: check Expo SDK 58 / RN 0.88 / Fabric support, record the
reason here, and remove the one it replaces.

| Concern | Choice | Why | Rejected |
| --- | --- | --- | --- |
| Navigation | Expo Router, one native stack (`react-native-screens`) over the tabs; same paths as the web | Inner pages cover the tab bar; the page below stays alive with its scroll; gesture and transition are the system's | One stack per tab |
| Back | `BackHandler` + stack; the topmost layer (menu, sheet, page) closes first | Android convention | Predictive back while RN 0.88 only receives it on Android 16+ |
| Sheets | `@lodev09/react-native-true-sheet` | System sheet: drag, detents and inner scroll in one gesture; footer rides the keyboard | RN `Modal` with a hand-made drag; `@gorhom/bottom-sheet` |
| Menus, confirms, toasts | Own layer above sheets | Our look, above any sheet, without stealing focus | RN `Modal` (new window: closes the keyboard, swaps system bars) |
| Keyboard | `react-native-keyboard-controller` | Follows the system animation; lifts only a covered field | `KeyboardAvoidingView`, `keyboardDidShow` animations |
| In-page tabs | `react-native-pager-view` 10 | The finger drags real content | Hand-made pagers |
| Touch | Gesture Handler `Touchable` | Response does not wait for JS | `Pressable` |
| Lists | FlashList 2 | Recycles and measures itself | `FlatList` |
| Reorder | `react-native-sortables` | Off the JS thread, auto-scroll | — |
| Animation | Reanimated 4 with the web's motion tokens | UI thread; respects reduced motion | `Animated`, `PanResponder` |
| Styling | Uniwind (Tailwind 4) with the web's token names | Web class names mean the same; theme switches without re-render, right at first frame | StyleSheet + a hand-kept palette |
| Themes | One source in `packages/domain/src/theme-tokens.ts`; `npm run themes:generate` writes the web's `themes.generated.css` and the app's `src/theme/themes.generated.css` (one Uniwind `@variant` per theme id, colours resolved, `light`/`dark` = Clube Neon), `theme-shapes.generated.ts` (radii, fonts, gradients, shadows, pattern, scene, Ilha Pacífica's section colours) and `theme-ids.generated.json` (Metro `extraThemes`); `Uniwind.setTheme(<theme id>)` | Identical values, no drift; same `--color-*` names, so `bg-bg-2` means the same on both | Hand-kept copies per app |
| Fonts | Bundled in the app, the same families as the web: Geist, Geist Mono, Nunito, Fredoka, Gelasio (Deluxe, for Georgia) and Domitian (Bosque Luminoso, for Palatino), TTF + licence in `apps/mobile-next/assets/fonts/`, family names and weights in `themeFontFamilies` | Present at first frame, same letters; Android has no Georgia or Palatino, so the web uses the same open substitutes | System fonts; Georgia/Palatino on the web only |
| Icons | Lucide on both | Same names, same drawing | Ionicons in the app |
| Device prefs | MMKV | Synchronous: theme before first paint | AsyncStorage for prefs |
| Data | `packages/data` `DataClient` + shared query hooks | One rule for both | Supabase calls from screens |
| Builds | Local Gradle/Xcode, serialized; no EAS or Expo cloud | No queue; reproducible | EAS cloud builds |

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
- Behaviour that depends on the phone maker (audio, system settings) is checked on the real phone; the emulator runs
  stock Android and hides it.
