# Desktop UI

The React app that runs in the Electron window and is served by Fastify. It replaces `dashboard/` (Vue) once it covers everything in it.

```bash
npm run dev        # the backend, on port 3000 (see docs/development.md for test data)
npm run ui:dev     # this app with hot updates, on port 5174
npm run ui:build   # production build in desktop-ui/dist, used by the end-to-end tests
npm run e2e -- --project=react
```

## Where things go

| Folder in `src`   | Holds                                                                                            | May import                         |
| ----------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------- |
| `app/`            | Router, error pages, app-wide providers                                                          | everything                         |
| `routes/`         | One small file per address: search schema, data to load, page component                          | everything below                   |
| `features/<name>` | A page and its parts, texts and pure logic                                                       | everything below, no other feature |
| `domain/`         | Pieces that know our data and serve several features: category and owner options, merchant marks | `api`, `ui`, and below             |
| `api/`            | Queries and writes, one file per resource                                                        | `platform`, `lib`                  |
| `ui/`             | Controls that know nothing about money                                                           | `i18n`, `platform`, `lib`          |
| `i18n/`           | Language, texts, number and date formats                                                         | `platform`, `lib`                  |
| `platform/`       | The desktop bridge, shortcuts, theme                                                             | `lib`                              |
| `lib/`            | Small pure functions                                                                             | nothing                            |

ESLint enforces the last column. `@/` is `src`, `@shared/` is the code shared with the backend (`src/shared` at the root). Inside a feature, import with `./`. No `index.ts` files that re-export: they pull whole pages into the first download.

## Adding a page

1. **Describe the endpoint** in `src/shared/api/<resource>.ts`: Zod schemas for what it accepts, types for what it returns. Fastify validates with the schemas and is type-checked against the responses. The UI imports only the types.
2. **Add its queries and writes** to `src/api/<resource>.ts`. Copy `api/transactions.ts`.
3. **Write the route** in `src/routes`. It validates the address, waits for the data with `preload(...)`, and names the page component. Export only `Route`, or the page is no longer split off.
4. **Build the page** in `src/features/<name>`. `features/activity` is the worked example.
5. **Write the React driver** in `e2e/drivers/react`, so the existing journeys run against it.

## Rules

**The address holds the view.** Month, filters, sort and the open record are search parameters, checked by a `zod/mini` schema made of the parts in `lib/search-params.ts`. A broken value is ignored, never an error. Changes within a page replace the address, so Back always leaves the page and finds it again as it was.

**Server data lives in TanStack Query and nowhere else.** There is no global store. State that no other component needs stays in `useState`; a few preferences use `lib/stored-choice.ts`.

- Read with `useSuspenseQuery` inside a `<Section>`. The section shows the failure of its own part and offers a retry; the rest of the page keeps working. Its `shows` prop makes a failed part try again when the filters change.
- Route loaders only fill the cache and never throw.
- Query keys start with a resource from `api/resources.ts`. That file also says what is computed from what, so a write names what it changed (`meta: { changes: ['transactions'] }`) and everything that depends on it refreshes. No screen keeps its own list of queries to refresh.
- Requests are not retried on their own. The server is on the same machine, so a failure is a real one.

**Edits to versioned records go through an edit queue** (`api/edit-queue.ts`). The change shows at once, as a layer over the server's data (`withEdit`), so nothing has to be rolled back. Quick changes to one record are merged, a lost reply is retried without saving twice, and a conflict waits for the person. Other writes are ordinary mutations. A failed write shows a message by itself, unless its screen does (`meta: { showsOwnError: true }`).

**Texts** sit beside the feature in `texts.ts`, in English and Hebrew; a missing translation is a type error. Read them with `useText`, never through a plain function: the compiler would keep the old language on screen. Numbers and dates come from `useFormat`.

**Right to left** works through logical classes (`ms-`, `ps-`, `start-`, `text-end`). Only the window's own buttons use left and right, because the system keeps them there. Amounts are `dir="ltr"`, names from outside are in `<bdi>`.

**Native feel.** Ask `platform/` for anything that differs between Mac, Windows and a browser, and never test for a system elsewhere. Labels cannot be selected; values that people copy have `select-text`. The strip at the top of a `Page` drags the window.

**Speed** has budgets: run `npm run perf` before and after work on a page, and add each new page to `e2e/perf/pages.ts` (see [e2e/README.md](../e2e/README.md#speed)). Page code loads by itself while the app is idle. Two costs we measured and avoid: a whole-page view transition delays every page change and swallows clicks until it ends (47 to 314 ms), so animate the part that moves instead; and a Base UI select in every row of a long list costs a third of the first drawing, so rows use `SelectButton` and share one `SelectMenu`.

**The security policy** allows no remote files, no inline scripts and no `eval`. Use `zod/mini`, bundle every font and logo, and never fetch a merchant's logo: it would reveal where the person shops.

**No `useMemo` or `useCallback`:** React Compiler does this work. `memo` is only for the rows of long lists, which the compiler renders as one block.

**Tests.** Journeys in `e2e/` prove behaviour. Vitest is for logic with many cases, such as the edit queue and the address of Activity.

## Why this stack

For someone who last used React a few years ago. Checked against the official docs and a test app in December 2026.

| Choice                            | Instead of                          | Because                                                                                                                                                |
| --------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **React 19 with React Compiler**  | Memoizing by hand                   | The compiler skips work that did not change. `useMemo` and `useCallback` disappear from the code.                                                      |
| **Vite, client only**             | Next.js, server components          | The server is on the same machine and the app opens from disk. There is nothing to render on a server. Create React App is retired.                    |
| **TanStack Router**               | React Router                        | Addresses and search parameters are typed and validated, which matters here because filters live in them. Pages load when the pointer rests on a link. |
| **TanStack Query**                | Redux, `useEffect` with `fetch`     | Nearly all our state belongs to the server. Query caches, refreshes and shares it. Fetching in effects is what React's own docs advise against.        |
| **Suspense and error boundaries** | `isLoading` in every component      | Components are written as if the data were there. Waiting and failing are handled once, in `Section`.                                                  |
| **Base UI**                       | Radix, writing our own              | Accessible, unstyled menus, selects, dialogs and toasts from makers of Radix and Floating UI, in active development.                                   |
| **Tailwind 4 on CSS variables**   | CSS-in-JS                           | Styles are built ahead of time. Colours and spacing are named once in `styles.css`; themes only change the variables.                                  |
| **CSS transitions, then Motion**  | Animating everything with a library | Popups and hovers need only CSS. Motion loads later, for movement that CSS cannot do.                                                                  |
| **ECharts, loaded when needed**   | A React chart library               | It covers every chart we have, including the cash flow diagram.                                                                                        |
| **Plain texts in TypeScript**     | i18next                             | Two languages, all typed, no runtime.                                                                                                                  |

Left out on purpose: forms library, table library, virtual lists, a global store. Add one when a screen proves it needs it.

TypeScript stays on the version of the rest of the repository until its lint rules support the next one.
