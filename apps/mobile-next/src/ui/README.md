# UI kit

Same names and looks as the web's `apps/web/src/components/ui`, built with the phone's mechanisms. Classes use the
web's token names (Uniwind); copy comes from `packages/domain` labels. `/dev/ui` shows every piece in every theme.

| File | Pieces |
| --- | --- |
| `base.tsx` | `Text` (`display` for the theme's display font), `Icon` (Lucide names, `scripts/icons.mjs` regenerates `icons.gen.ts`), `Press` (tap, long-press `menu`), `haptic` |
| `button.tsx` | `Button` (filled, tinted, gray, plain, destructive, glass; sm/md/lg; `grow`, `loading`, `menu`), `IconButton`, `ButtonRow` |
| `list.tsx` | `Card`, `ListTitle`, `ListSection`, `ListRow` (chevron, trailing, `menu`), `SectionHeader` |
| `controls.tsx` | `Chip`, `ChipRow`, `Segmented`, `Switch` |
| `fields.tsx` | `TextField`, `TextArea`, `SearchField` (keyboard-controller lifts only a covered field) |
| `feedback.tsx` | `EmptyState`, `Skeleton`, `ListSkeleton`, `QueryState` (loading, error with "Tentar de novo", empty) |
| `media.tsx` | `Poster` (expo-image, title fallback), `Avatar` |
| `rating.tsx` | `Stars`, `AverageRating`, `RatingInput` (drag and tap on the UI thread; 10-point scale per preference) |
| `like.tsx` | `LikeHeart`, `LikeButton` |
| `sheet.tsx` | `Sheet` on TrueSheet: title, trailing action, footer, `dirty` asks before discarding |
| `screen.tsx` | `TopBar`, `Screen` (scroll, keyboard, refresh, hero), `ScreenList` (FlashList), `TabScreen` (chips + pager) |
| `overlays.tsx`, `overlayStore.ts` | Top layer above sheets: `menu`, `confirm`, `choose`, `toast` (with undo) |
| `hold-wheel.tsx` | `useHoldWheel(spec, { anchor })`: the web's hold wheel, opened by long press, drag to pick |
| `hold-list.tsx` | `useHoldList(menu, { measure })` and `holdList.openFrom(menu, frame)`: the web's hold list |
| `hold-press.ts` | `QuickMenu`/`QuickItem` types shared by both hold menus |
| `measure.ts` | `useFrame()` measures a view in window coordinates for anchored menus |

## Building a screen

1. Route file in `src/app` at the web path renders a component from `src/areas/<area>`.
2. Wrap the page in `Screen` (or `ScreenList`/`TabScreen`); `back` names the fallback path.
3. Read data with hooks from `packages/client` (add one there when the web needs the same); show it through
   `QueryState`.
4. Navigate with `go(path)` using the web's paths; actions that open sheets use the stores in `src/components`.
5. Check it in all six themes against the web at 390 px.

## Not in the kit yet

`Select`, `DatePicker` (day/month/year), `Sortable` (`react-native-sortables` is installed), `Popover`, `GameCover`
with editions and reflection, `ClubMark`, glass blur (glass is an opaque token colour today).
