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
- `network` breaks one request: never sent, reply lost, or refused. `guard` fails the test on page errors, requests that leave the app, and failed responses the spec did not announce with `guard.expectFailure`.
- Options per test: `test.use({ world: 'firstRun', language: 'he', theme: 'dark', desktop: {} })`.
- The clock starts at 10:00 on 15 September 2026, in both the server and the page, and keeps ticking.

## What is real

Everything in this repository: routes, services, database, migrations, streaming, the Advisor agent and its tools. Fakes replace only the AI model, the bank scraper library, and outgoing network calls (exchange rates answer, anything else is refused). A test cannot reach a real service, and keys in your shell are not passed on.
