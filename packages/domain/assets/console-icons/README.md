# Console icons

Monochrome SVG icons for the consoles in `platformCatalog`
(`packages/domain/src/catalog-taxonomy.ts`). Every file is the icon exactly as published by its
set (downloaded from the Iconify API, `https://api.iconify.design/<set>/<name>.svg`, on
2026-12-10); none was drawn or edited here. Every path uses `fill="currentColor"`, so the icons
take the text colour of any theme.

Web and app read the same data: `scripts/generate-console-icons.mjs` turns these files into
`packages/domain/src/console-icon-paths.ts` (`--check` compares without writing), and
`packages/domain/src/console-icons.ts` maps each IGDB platform id to an icon
(`consoleIcon(platform)` returns the `viewBox` and paths; the web renders them in an `<svg>`, the
app with `react-native-svg`).

To add a console: put the set's SVG here, add a row below, map its id in
`CONSOLE_ICON_BY_PLATFORM`, then run `node scripts/generate-console-icons.mjs`.

## Sets and licences

| Set | Version | Licence | Copyright and attribution |
| --- | --- | --- | --- |
| [Simple Icons](https://simpleicons.org) | 16.40.0 | CC0 1.0, [`licenses/simple-icons-CC0-1.0.md`](licenses/simple-icons-CC0-1.0.md) | None required. |
| [Teenyicons](https://teenyicons.com) | 0.4.1 | MIT, [`licenses/teenyicons-MIT.txt`](licenses/teenyicons-MIT.txt) | Copyright (c) 2020, Anja van Staden. |
| [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) | 1.1.348 | MIT, [`licenses/fluentui-system-icons-MIT.txt`](licenses/fluentui-system-icons-MIT.txt) | Copyright (c) 2020 Microsoft Corporation. |
| [Material Design Icons](https://pictogrammers.com/library/mdi/) | as served by Iconify on 2026-12-10 | Apache 2.0, [`licenses/material-design-icons-LICENSE.txt`](licenses/material-design-icons-LICENSE.txt) and [`licenses/Apache-2.0.txt`](licenses/Apache-2.0.txt) | Pictogrammers. |

The logos are trademarks of their owners (Sony, Microsoft, Nintendo, Sega, Apple, Google, the Linux
Foundation). The licences above cover the drawings; the marks are used only to name the console a
person owns.

## Files

| File | Set and icon | Consoles (IGDB id) |
| --- | --- | --- |
| `pc.svg` | Simple Icons `windows` | PC (6) |
| `linux.svg` | Simple Icons `linux` | Linux (3) |
| `macos.svg` | Simple Icons `macos` | macOS (14) |
| `ios.svg` | Simple Icons `ios` | iOS (39) |
| `android.svg` | Simple Icons `android` | Android (34) |
| `playstation.svg` | Simple Icons `playstation` | PlayStation (7) |
| `playstation-2.svg` | Simple Icons `playstation2` | PlayStation 2 (8) |
| `playstation-3.svg` | Simple Icons `playstation3` | PlayStation 3 (9) |
| `playstation-4.svg` | Simple Icons `playstation4` | PlayStation 4 (48) |
| `playstation-5.svg` | Simple Icons `playstation5` | PlayStation 5 (167) |
| `playstation-portable.svg` | Simple Icons `playstationportable` | PlayStation Portable (1000008) |
| `playstation-vita.svg` | Simple Icons `playstationvita` | PlayStation Vita (1000009) |
| `xbox.svg` | Simple Icons `xbox` | Xbox (1000010), Xbox 360 (12) |
| `xbox-one.svg` | Fluent UI `xbox-one-console-20-filled` | Xbox One (49) |
| `xbox-series.svg` | Fluent UI `xbox-console-24-filled` | Xbox Series X\|S (169) |
| `nes.svg` | Teenyicons `nes-solid` | Nintendo Entertainment System (1000002) |
| `super-nintendo.svg` | Teenyicons `snes-solid` | Super Nintendo (19) |
| `nintendo-64.svg` | Teenyicons `n64-solid` | Nintendo 64 (4) |
| `gamecube.svg` | Simple Icons `nintendogamecube` | GameCube (21) |
| `wii.svg` | Simple Icons `wii` | Wii (5) |
| `wii-u.svg` | Simple Icons `wiiu` | Wii U (41) |
| `nintendo-switch.svg` | Simple Icons `nintendoswitch` | Nintendo Switch (130) |
| `nintendo-switch-2.svg` | Teenyicons `nintendo-switch-solid` | Nintendo Switch 2 (1000001) |
| `game-boy.svg` | Material Design Icons `nintendo-game-boy` | Game Boy (1000003), Game Boy Color (1000004) |
| `game-boy-advance.svg` | Teenyicons `gba-solid` | Game Boy Advance (1000005) |
| `nintendo-3ds.svg` | Simple Icons `nintendo3ds` | Nintendo DS (20), Nintendo 3DS (37), New Nintendo 3DS (1000014) |
| `sega.svg` | Simple Icons `sega` | Mega Drive (1000006), Dreamcast (1000007), Sega Saturn (1000011), Master System (1000012), Game Gear (1000013) |
| `generic.svg` | Teenyicons `game-controller-solid` | Any console outside the catalog |

Consoles that share a file have no openly licensed icon of their own in these sets (checked on
Iconify on 2026-12-10); they show their family's mark, and the name beside the icon tells them apart.
