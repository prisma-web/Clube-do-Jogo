# End-to-end tests

User journeys in a real browser against the local full stack that Harbor runs (`fullstack`: Next.js on
http://127.0.0.1:43122, local Supabase on 54381, Mailpit on 54384). Nothing here starts a server;
`CLUBE_E2E_URL` points the suite at another one.

```sh
npm run test:e2e                         # the whole suite (6–11 minutes on the shared dev server)
npm run test:e2e -- tests/e2e/clubs.spec.ts
npm run test:e2e -- --grep-invert @slow  # skip the tagged slow checks
npm run test:e2e -- --grep "quick deck"  # one journey by name
```

- **Data.** Each test makes its own accounts (`e2e-<run>-<name>-…@local.test`) and clubs, so tests are
  independent and can run in any order. The global teardown deletes this run's accounts, their clubs and
  every row that pointed at them (`cleanup.ts`); the global setup also removes leftovers older than two hours
  from an interrupted run. `CLUBE_E2E_KEEP_DATA=1` keeps the data for inspection. The seed accounts
  (`catalogo@`, `ana@`, …) are never used or changed.
- **Setup shortcuts.** A journey is tested once through the UI (creating a club, starting a cycle, joining
  with a code); other tests set up the same state with `clubFixture` (the app's own RPCs, as the owner) or
  rows written with the service role, and spend their time on what they cover.
- **Shared dev server.** `next dev` compiles routes on first hit and slows down when the machine is busy:
  the global setup requests every route once, `settle()` waits for the boot splash and `openGame()` gives a
  game page up to a minute. One worker on purpose.
- **Back.** Desktop Chrome sends Esc to the page's CloseWatchers, the same request Android's Back makes, so
  tests press Escape for "Back closes the top layer"; URL dialogs (`?modal=`) use the browser's Back/Forward.
- **PWA.** `pwa.spec.ts` needs the production build that Harbor's `smoke` environment serves on 43123
  (`npm run build`, then start `smoke`); without it, it is skipped.
- **Browser.** Google Chrome at `/usr/bin/google-chrome` when installed (or `PLAYWRIGHT_CHROMIUM_PATH`),
  otherwise Playwright's Chromium (`npx playwright install chromium`).
- **Retries.** One retry by default, for the dev server recycling its worker mid-run; such a test shows as
  "flaky" in the report. `CLUBE_E2E_RETRIES=0` turns it off.
- Failures keep a trace in `.local/e2e-results/<run>/` (`npx playwright show-trace <trace.zip>`).

| Spec | Covers |
| --- | --- |
| `clubs.spec.ts` | create a club and set its cycle game from the game page; hero named by cycle length (month, week, "da vez"); invite with a code and join from a second browser; invite link through sign-in; voting (add, "Jogaria", quick deck); conversation in real time; clubs closed to visitors and non-members; removed member |
| `diary.spec.ts` | Registrar (status, stars, review) on the game page and the club progress projection; "Nos seus clubes"; notes page; favorites (five, ordered) and vitrine; add to a new list |
| `profiles.spec.ts` | follow from a public profile (followers see more, private never); "Ver como os outros veem"; signed-out profile, list, Buscar and game page; sign in from a game page and sign out |
| `goty-neutral.spec.ts` | "Neutro" from the quick deck is stored and not asked again; GOTY 2026 for any account (an old club link opens `/goty-2026`, a guess saved with and without a club, someone's guesses opened by id) |
| `custom-games.spec.ts` | custom club game from the voting search, badge, members only (outsider and visitor get "Jogo não encontrado") |
| `notifications.spec.ts` | opening the notifications marks them read; they stay "new" for the visit, the bell badge clears, and a second visit shows them read |
| `navigation.spec.ts` | Back closes sheet, menu and hold menu; `?modal=` dialog closes on Back and reopens; "Port" ranks Portal first |
| `email-auth.spec.ts` | sign-up keeps `next`; password recovery and reauthentication code through Mailpit |
| `catalog-requests.spec.ts` | a pending catalog request polls until published, without resubmitting |
| `themes.spec.ts` | `@slow`: six themes at phone and desktop widths, no horizontal scroll, axe WCAG 2.1 AA |
| `pwa.spec.ts` | production service worker caches and offline page (needs the smoke build) |
