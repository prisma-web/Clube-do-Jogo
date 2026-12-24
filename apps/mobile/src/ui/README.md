# UI kit

Same names and looks as the web's `apps/web/src/components/ui`, built with the phone's mechanisms. Classes use the
web's token names (Uniwind); copy comes from `packages/domain` labels. `/dev/ui` shows every piece in every theme
(`?tema=<id>` picks the theme, `?secao=base|escolhas|visual|formularios|menus` the section).

## Rules

- A screen is built from these pieces. Missing one? Add it here (and to `/dev/ui`) instead of styling a one-off
  in an area; an area never imports `react-native` primitives for something the kit already draws.
- One size scale: Metro's `rem` is 17 px (`polyfills.rem`), so `h-11` is 46.75 and `size-10` is 42.5. Code that
  computes sizes in JS uses `REM` from `@/theme` (`2.75 * REM`), never a guessed 44.
- Touch goes through `Press` (Gesture Handler `Touchable`), gestures through Gesture Handler hooks and Reanimated
  on the UI thread. No `Pressable`, no `PanResponder`, no `Animated` from React Native.
- Overlays (menu, popover, hold menus, alert, toast) live in the top layer (`overlayStore.ts` + `OverlayHost`), never
  in a React Native `Modal`. Each one closes on Back before the sheet or page below it (`useBackClose`).
- Text that sits in an exactly measured box (segments, pills) gets `Math.ceil(width) + 1`: Android rounds sub-pixels
  down and ellipsizes a single line that "fits".
- A flex row that shrinks to its content stretches its `grow` children to the space it is offered (Yoga). A control
  that must stay compact in a row (`Segmented`, chips) sets explicit widths or `self-start`.
- Labels a member reads come from `packages/domain/src/labels.ts`; only demo strings in `src/dev` are typed here.
- Theme material comes from the generated theme (`@/theme/surfaces`: `useFill`, `useThemeTokens`, `useThemeShape`,
  `nativeShadow`), never from a table typed in a piece. Gradients are drawn by `Paint` (react-native-svg), CSS shadows
  go through `nativeShadow` (outer on the view, inset on an overlay between the paint and the content). Ilha
  Pacífica's per-section tokens come from `ThemeSection`: each stack page and main tab provides the section of its
  own route (`src/shell/PageFrame.tsx`, `src/shell/TabPages.tsx`); only the tab bar follows the current path
  (`SectionScope`). See "Page entry" in `docs/app-nativo.md`.

## Pieces

| File | Pieces | Use it for |
| --- | --- | --- |
| `base.tsx` | `Text` (`display` for the theme's display font; `heading="heading"` for the web's h1/h2 and `heading="subheading"` for h3, with the theme's heading font and weight; `uppercase` or `tracking-*` text takes the theme's `caps-font`, like the web), `Icon` (Lucide names; `apps/mobile/scripts/icons.mjs` regenerates `icons.gen.ts`), `Press` (tap, long-press `menu`, `menuOnTap`, `onMenuOpen` with the id of the opened menu), `haptic` (from `haptics.ts`: Android system haptic constants, iOS feedback generators) | Every text, icon and touch |
| `button.tsx` | `Button` (filled, tinted, gray, plain, destructive, glass; sm/md/lg; `iconAfter`, `grow`, `wrap` (label on up to two lines), `loading`, `menu`, `textClassName`), `IconButton`, `ButtonRow`, `useButtonFill` (`{ fill, ink }` for a selected cell painted like the filled button) | Actions. Fill, shadows, stripes and press depth per theme come from `themeShapes[id].buttons` |
| `paint.tsx` | `Paint` (a theme paint or colour drawn as an absolutely filled SVG: linear angle, repeating stripes, radial shape/size/`at`, stop positions in px or %, `placement`), `Surface` (paint + CSS shadow + CSS border + radius), `roundedRect`, `cssLength`, `svgColor` | Any gradient the web draws with CSS: button fills, medals, card surfaces, tab indicator, scene layers |
| `controls.tsx` | `Chip` (`size` sm/md), `ChipRow`, `Segmented` (sm/md, `block`, options with an `icon`), `Switch` | Filters, short exclusive choices, on/off |
| `select.tsx` | `Select` (field with label), `RowSelect` (value at the end of a `ListRow`) | One choice out of a list; the list opens in a popover anchored to the field |
| `date-time-field.tsx` | `DateTimeField` (date + typed time, `required`, `min`, `live` errors), `useDateTime` (value, raw parts, touched, `error(rules)`) | A deadline or a meeting time; rules and errors from `@clube-do-jogo/domain` `when.ts` |
| `date-picker.tsx` | `DatePicker` (row or field), `Calendar` (swipe or arrows between months), `MonthPicker`, `YearPicker`, `CalendarPanel` | Day, month or year; dates come from `@clube-do-jogo/domain/calendar` |
| `popover.tsx` | `Popover` (anchored panel, `align`, `matchWidth`), `TitleMenu` (page title with a chevron that opens a menu), `useRotation` | Content anchored to a trigger; it scrolls when taller than the room |
| `fields.tsx` | `TextField` (`trailing`, `action`, `inputClassName` for the input itself, such as a centred code), `TextArea`, `SearchField` | Text input; keyboard-controller lifts only a covered field |
| `form.tsx` | `Notice` (error, success, info), `Stepper`, `RowNumber`, `FormRow` | Form messages, numbers in rows, a row with its own error |
| `disclosure.tsx` | `Disclosure` (summary, meta, controlled or not) | A row that expands in place |
| `list.tsx` | `Card` (the web's `.card`: `surface-card` paint, `card-shadow`, Ilha Pacífica's `main-card-border`; `panel` for what the web draws as a page `article`: `panel-fill`/`panel-paper`, `panel-border` or `panel-edge`, `panel-radius`, `panel-shadow`), `ListTitle` (the theme's `list-title-*` colour, font, case, tracking), `ListSection`, `ListRow` (chevron, `chevron={false}` for an action row, trailing, `menu`, `subtitleLines`), `SectionHeader` | Grouped rows. Inside a sheet a `ListSection` goes full width with hairlines, like the web's phone sheet |
| `sortable.tsx` | `Sortable`, `SortableGrip` | Reordering a list by its grip; auto-scrolls the `Screen` it sits in; accessibility actions move up and down |
| `scroller.tsx` | `HorizontalScroller` | A row of cards that scrolls sideways, edge to edge |
| `feedback.tsx` | `EmptyState`, `Skeleton`, `ListSkeleton`, `QueryState` (loading, error with "Tentar de novo", empty) | Every query on a screen |
| `media.tsx` | `Poster` (expo-image, title fallback), `Avatar`, `hueOf` | Game art and people |
| `game-cover.tsx` | `GameCover` (editions pack, reflection) | Covers that show editions or sit on a floor |
| `club-mark.tsx` | `ClubMark`, `ClubPhoto`, `clubArtColors` | A club's mark or photo |
| `people.tsx` | `PersonAvatarStack` | Who voted, played or follows |
| `medal.tsx` | `PlacementMedal`, `cssRadii` | Ranking places: `medal-N` paints, `medal-radius` (elliptical corners), `medal-shadow` and `medal-ring` from the generated theme |
| `vote.tsx` | `VoteButtons`, `choiceLooks` | Não / Neutro / Jogaria, with counts or as the deck's round buttons |
| `badges.tsx` | `Badge`, `Bubble`, `Counts`, `Indicator` | Unread counts, chat bubbles, stat pairs, dots |
| `glass.tsx` | `Glass` | Floating surfaces over art |
| `rating.tsx` | `Stars`, `AverageRating`, `RatingInput` (drag and tap on the UI thread; 10-point scale per preference) | Ratings |
| `slider.tsx` | `Slider` (min, max, step; `value` a number or a shared value; `onChange` a worklet runs on the UI thread, a plain function on JS; `ticks` for haptics per step; adjustable with increment/decrement) | Zoom and intensity: drag and tap on the UI thread, the web's range input |
| `like.tsx` | `LikeHeart`, `LikeButton` | Favourites |
| `sheet.tsx` | `Sheet` on TrueSheet (title, trailing action, footer, `dirty`, `scrollKey`: back to the top when it changes; its scroll view is the `ScreenScroll` a `Sortable` inside drives), `useDiscardGuard`, `DiscardGuard`, `useInSheet` | Forms and pickers that slide up. Parts report changes with `useDiscardGuard(value)`; Back, drag and Cancelar then ask before discarding. A focused multiline field stays whole above the keyboard |
| `screen.tsx` | `TopBar` (back chevron in the accent colour, Ilha Pacífica's scalloped edge from `topbar-scallop`), `Screen` (scroll, keyboard, refresh, hero), `MediaScreen` (a page that starts with art: `leading` and `trailing` buttons stay over it and a solid top bar with a hairline fades in behind them once the art scrolls away; profile and game page), `ScreenList` (FlashList), `useTabState` (filters of a tab page that survive its unmount; `TabScreen memory=` keeps them and the scroll offset for the session), `TabScreen` (segmented tabs with icons, `accessory` under them, `loading` = the content shown under the bar and tabs while the page loads, controlled by `value`/`onChange`, pages rendered next to the current one and kept once visited, each page its own scroll with `onRefresh` and `ScreenScroll`; at its first or last page a swipe goes on to the main tab pager; no swipe while a hold menu or sheet is open), `useScreenScroll` | The frame of every page |
| `page-entry.tsx` | `BodyGate` / `usePageBody()` (the page body mounts at `transitionStart`, after the frame; `Screen`, `MediaScreen`, `ListScreen` and `TabScreen` use it already), `AfterEntry` (children mount when the stack page's slide ends and fade in; `fallback`, `className`), `usePageEntered()`, `useRevealCount(total)` (first 12, then 16 per idle callback after entry) | Sections below the fold, heavy art and long non-virtualized lists of a pushed page ("Page entry" in `docs/app-nativo.md`) |
| `page-tabs.tsx` | `PageTabs` (segmented tabs + a pager that sits inside a scrolling page, as tall as its page) | Tabs below other content of a page (GOTY) |
| `presence.ts` | `anyLayerOpen()`, `useAnyLayerOpen()` | Whether a sheet, menu, popover, alert or hold menu is open (gates wait for it) |
| `overlays.tsx`, `overlayStore.ts` | `menu`, `showPopover`, `confirm`, `choose`, `toast` (with undo), `OverlayHost`, `usePresence` | The top layer above sheets |
| `back-close.ts` | `useBackClose` | A layer that closes on Back before what is below it |
| `hold-wheel.tsx` | `useHoldWheel(spec, { anchor })` | The web's hold wheel: long press, drag to pick, release |
| `hold-list.tsx` | `useHoldList(menu, { measure })`, `holdList.openFrom(menu, frame)` | The web's hold list |
| `hold-press.ts` | `QuickMenu`, `QuickItem`, `useHoldGesture` | Shared by both hold menus |
| `measure.ts` | `useFrame()` | Window coordinates of a view for anchored layers |

## How to build a screen

The `/jogos/[id]/registros` page is the worked example; `/jogos/[id]` is the same with a hero instead of a top bar.

1. **Route file** at the web's path. It reads params and renders the area component; nothing else.

   ```tsx
   // src/app/jogos/[id]/registros.tsx
   export default function GameRegistrosRoute() {
     const { id } = useLocalSearchParams<{ id: string }>();
     return <GameRegistrosPage gameId={id} />;
   }
   ```

2. **Area component** in `src/areas/<area>/` (`src/areas/games/GameRegistrosPage.tsx`). Areas own their screens;
   things two areas use go to `src/components` (game card, registro sheet) or, if they are generic, to this kit.
3. **Frame**: `Screen` for a scrolling page (`title`, `subtitle`, `back` = the path Back falls back to, `trailing`
   actions), `ScreenList` for a long list, `TabScreen` for in-page tabs. The tab bar shows where the web shows it
   (`showsPhoneTabBar` in `packages/domain/src/sections.ts`).
4. **Data** from `packages/client` hooks (`useGame`, `useGameRegistros`, …); add the hook there when it is missing,
   so the web can use it too. Render queries through `QueryState` with a skeleton the shape of the content:

   ```tsx
   <Screen title="Registros" subtitle={game?.title} back={gameHref(gameId)} trailing={<IconButton icon="plus" … />}>
     <QueryState query={registros} skeleton={<Skeleton className="h-[7.5rem] w-full rounded-card" />}>
       {(data) => …rows…}
     </QueryState>
   </Screen>
   ```

5. **Actions** call shared hooks (`useGameActions().run(game, action)`); writes are optimistic with an undo toast from
   `packages/client`. Forms open in a `Sheet` through a store in `src/components` (`openRegistroSheet`).
6. **Navigation** with `go(path)` / `goBack()` from `src/lib/nav`, using the web's paths.
7. **Check** the page on the emulator in all six themes against the web at 390 px (`/dev/ui` for the pieces).

`TextLink` (`src/ui/link.tsx`): inline link inside a `Text`, accent colour, link role; `href` navigates with `go`, `onPress` for anything else.
