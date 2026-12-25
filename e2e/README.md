# End-to-end journeys

Playwright tests of what people do with the app, against the real backend and a production build of the UI. Each test starts its own server with its own temporary database, so tests run in parallel and never see each other's data.

```bash
npm run build                          # backend and UI, needed after each change to them
npm run e2e -- --project=vue           # every journey in the Vue UI
npm run e2e -- --project=react         # every journey the React UI supports
npm run e2e -- --project=vue activity -g "note"
npx playwright show-report .e2e/report
```

Two runs at the same time need their own `--output .e2e/<name>`, or they delete each other's results.

## Layers

| Folder             | Knows about                                                                      |
| ------------------ | -------------------------------------------------------------------------------- |
| `specs/`           | What a person wants and what must be true afterwards. No selectors, no UI names. |
| `drivers/contract` | One interface per area, in the user's words.                                     |
| `drivers/vue`      | How to do it in the Vue UI.                                                      |
| `drivers/react`    | How to do it in the React UI.                                                    |
| `support/`         | Fixtures: `app`, `backend`, `network`, `guard`.                                  |
| `backend/`         | The server process, its data, and fakes for services outside the app.            |

## Writing a journey

- Name the test after the goal: "moves a purchase to another month", not "date input works".
- Assert outcomes: amounts, saved records through `backend.get`, and addresses. Not classes, markup or layout. Compare copy only when the words are the outcome.
- Wait with `expect.poll(() => app.area.read())`. Never sleep. Drivers do not assert.
- Driver reads return plain values: numbers for money (negative is spending), ISO dates, labels as shown. Read a list in one `evaluateAll`, so a render in the middle cannot mix two states.
- Arrange special data in the spec through `backend.send`, as another device would. `backend/world.ts` holds the named records every test starts with.
- `network` breaks or holds requests: never sent, reply lost, held until released, refused, or disconnected. `guard` fails the test on page errors, requests that leave the app, and failed responses the spec did not announce with `guard.expectFailure`.
- Options per test: `test.use({ world: 'firstRun', language: 'he', theme: 'dark', desktop: { platform: 'darwin' } })`.
- The clock starts at 10:00 on 15 September 2026, in both the server and the page, and keeps ticking.

## What is real

Everything in this repository: routes, services, database, migrations, streaming, the Advisor agent and its tools. Fakes replace only the AI model, the bank scraper library, Telegram, and outgoing network calls (exchange rates answer, anything else is refused). A test cannot reach a real service, and keys in your shell are not passed on.

## Speed

Repeatable speed checks against a production build and a synthetic three-year database (~10,000 transactions), run once per UI in a single browser with reduced motion off. Results print as one table, write to `.e2e/perf/<ui>.json`, and exit with 1 if any budget in `perf/budgets.ts` is broken.

```bash
npm run perf                  # React UI (default)
npm run perf -- vue           # Vue UI baseline
npm run perf -- --shell       # also measure cold Electron start (needs npm run electron:prebuild)
```

What each number means:

- **Bundle (gzip)**: first JS is `index.html` entry scripts plus all static JS imports; shared by pages is the lazy JS that two or more pages use, without charts; largest page alone is what the heaviest page adds to that; CSS is all stylesheets in the build.
- **Cold start to usable**: fresh context with cache disabled, from navigation start until Activity shows rows and the main thread is free to answer a click (normal CPU and 4x throttled).
- **Page change**: click in sidebar navigation until the destination paints its content, measured on the first visit (no data yet; the page before it has been still for half a second, as when someone reads it) and on a return visit, at normal CPU and 4x throttled.
- **Input latency**: Event Timing (`PerformanceObserver` type `event`, `durationThreshold: 16`) from input to next paint on a four-page (~240-row) Activity list for search typing, opening details, ticking a row, and opening a row category select, at normal CPU and 4x throttled.
- **Desktop start (`--shell`)**: launching the isolated Electron shell (`electron/testing/launch.ts`) until the first page paints and the main thread is free.

Each timed measure repeats several times and reports the median (checked against the budget) alongside the worst sample. To add a newly built React screen to page-change measurements, append one line with its destination and driver-based readiness check to `perfPages.react` in `perf/pages.ts`.

Numbers from a busy machine mean nothing: check the printed `loadavg` and close heavy background work before trusting a regression or comparing runs.
