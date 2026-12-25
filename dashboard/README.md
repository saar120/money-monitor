# Desktop dashboard

Vue 3 SPA hosted by Fastify or Electron. The root npm workspace installs its dependencies. Run `npm run dashboard:dev` from the repository root; run `npm run dashboard:build` to typecheck and bundle it.

- Routes: `src/main.ts`; page and shared UI components: `src/components/`.
- HTTP and streaming API client: `src/api/client.ts`.
- Chart rendering: ECharts / vue-echarts; shared theme: `src/composables/useChartTheme.ts`.
- Colors and layout tokens: `src/style.css`; language and RTL: `src/lib/language.ts`.
- Interaction helpers: `src/lib/cardMotion.ts`, `src/composables/useMonthSwipe.ts`.

Home, Activity, Explore, and Advisor are the primary money views. Administration and scraping stay on the desktop. Preserve the backend's financial/date/currency semantics when changing a page.

For cross-client ownership, native dependency setup, checks, and synthetic browser QA, read [the development guide](../docs/development.md). For domain terms, read [CONTEXT.md](../CONTEXT.md).

## Desktop UI conventions

Use the shared Button, Input, Select and dialog components. Standard actions and fields are 36px high, icon actions are 36px square, and control labels are 13px. Use 36–39px navigation rows and 44px Activity and Review rows, allowing longer content to reflow. Typography uses the platform UI font, 14px body copy, 16px section headings, and 26px page headings. Tables and inspectors share a fine perimeter and a subtle surface tone; shadows are reserved for overlays. Use the shared content gutter and theme tokens for alignment and color. Use 10px corners for controls, 18px for panels and 20px for dialogs. Panel padding scales from 18px to 24px.

Activity, Review, Accounts and Categories each have one workspace. Report and settings pages share a reading column up to 1100px wide, and the page header aligns with it. Below 1120px the Accounts and Categories inspector becomes a modal drawer (`src/composables/useDrawerFocus.ts`). Their former `/advanced` URLs redirect while preserving query parameters. Accounts owns account creation and credential editing. AppLayout handles sign-in prompts across all workspaces through one live sync listener. Activity owns transaction filters and Effective Dates. Categories owns recategorization. Net Worth links to the asset detail pages for holdings and value changes.

In Activity, category, owner and inclusion save as soon as they change; an effective date moves a transaction between months, so it waits for Save and is kept when leaving the row. Cmd/Ctrl+F focuses search. Search covers all dates unless a date range is set. Escape clears a focused search and returns to the previous date scope. Shift-click extends a checkbox selection across visible rows. When data fails to load, pages show an error with Retry and never a zero or an empty state.

Home, Activity, and Review implement the [approved design language](../docs/design-language.md) in light and dark mode. Shared surface and selection tokens live in `src/style.css`; shell, merchant marks, and inline category controls use `src/design-language.css`. Home links preserve the selected owner, Reporting Date range, and reporting inclusion rules. Recent activity opens the selected record directly.

Activity shows reporting totals for the entire active filter, grouped by charged currency. Pending and excluded amounts do not contribute. The API returns these totals separately from the paginated rows; the UI never sums only the loaded page.

Subscriptions opens on a wall calendar of charged and expected payments. The API supplies every date in `charges`; `src/shared/subscription-calendar.ts` holds the month totals and the page curl shared with the iPhone, and `src/lib/pageFlip.ts` draws the turn. Merchant logos are bundled in `src/shared/brand-marks.ts`; never fetch them, because a request would reveal the merchant. Category pictograms are chosen in `src/shared/category-icons.ts` for both apps.

Review stages category, owner, inclusion, and Effective Date until confirmation. The decision saves atomically through `PATCH /api/transactions/:id/review`, rejects stale review fields, and offers Undo using `PATCH /api/transactions/:id/review/undo`. Undo restores the accepted decision's previous fields only if the transaction still matches its post-review state. Skip applies to the current browser session and keeps the transaction unresolved; reviewed, skipped, and remaining counts are distinct. Failed decisions retain the draft; explicit Reload discards drafts and starts from current server values.

Advisor keeps unsent drafts in memory while switching conversations. Leaving Advisor clears those drafts. Deleting a conversation requires confirmation.

The screen smoke verifies all routes in English/light and Hebrew/dark at 1024, 1280 and 1440px, shared control dimensions, accessible icon names, legacy redirects, menus, account sign-in/import, setup, the narrow-window inspector drawer (modal, focus contained, Escape returns to the row), and typed month entry. Keep these checks in sync when changing navigation.

First launch introduces the app and routes users to Accounts, with an option to explore first. Encryption is prepared automatically without replacing an existing key. Settings separates General (preferences, household, refresh presets, updates), Connections (Advisor and iPhone), and Advanced (AI tuning, custom refresh schedules, encryption, Telegram, and diagnostic data).

Desktop onboarding completion is tracked separately from security initialization (`ONBOARDING_COMPLETED`). New profiles resume setup until they finish or skip it; existing profiles without this flag keep their current entry point. General settings show household members; expense ownership rules are under Advanced.
