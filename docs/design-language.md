# Money Monitor design language

Current visual and interaction conventions for the desktop app. Use the [desktop guide](../desktop-ui/README.md) and [iPhone guide](../mobile/README.md) for platform behavior and implementation.

## Visual foundations

Both apps use [shared colors and motion](../src/shared/design/tokens.ts). The desktop adds its [window, typography and depth styles](../desktop-ui/src/styles.css). Use neutral surfaces and a quiet selection fill in the sidebar. Controls follow the system accent where available. Use the same bundled merchant logos and category colors across screens.

Money uses tabular numerals. Keep signs and currency symbols together in both languages. Let labels wrap or move above the amount at larger text sizes.

## Depth and component states

Choose the depth that matches the element. Panels use a fine edge. Menus and pickers float above them. Raised objects such as calendar marks can cast a stronger shadow. The desktop tokens are `--depth-panel`, `--depth-popup`, `--depth-object` and `--depth-sticker`.

Keep table rows in a single aligned surface. Do not make every row a floating card, transform rows on hover, or move amounts when actions appear. Fit a short queue's container to its rows. A hovered row gets a neutral tint and an action in a reserved slot; the selected row keeps its blue fill independently of pointer position. Avoid outlining the whole selected row unless it is the keyboard focus target. Hover-only shortcuts must also appear on focus, and the row's primary action must remain available without hover.

Category cells use readable text and a small persistent dropdown affordance. The open or keyboard-focused category cell receives an outline; other cells remain visually quiet. Avoid repeating colored pills and icons in the category column when merchant marks already provide recognition. Keep review status separate from category identity, and preserve identical merchant marks for identical merchants. Neutral menu hover and blue row selection should communicate different states clearly.

Use one containment boundary per group. Do not combine a strong border, shadow, contrasting header, and bright edge around the same resting component. In dark mode, a modest increase in surface lightness separates the workspace from the canvas; avoid luminous perimeter lines. Keep the inspector's actions close to the decision, with a simple divider if needed. Home pairs monthly spending and its pace chart with a linked summary of income, cash flow and household net worth. Show the review strip only when attention is needed or its data fails to load. Review reuses Activity's table and inspector treatments with a shorter queue and its own confirmation action.

Interaction supplies the remaining sense of responsiveness: a neutral hover fill, a visible active cell, accurate save feedback, and a clearly separated popup. Button presses can darken the fill for 100–150ms without movement. Keyboard navigation stays immediate, and reduced motion preserves state feedback. Static mockups only illustrate states; validate their behavior in a working component before adoption. Essential controls, focus indicators, and text must remain legible even when decorative boundaries are subtle.

## Subscriptions calendar

Subscriptions opens on a wall calendar of charged and expected payments. Its paper, rings and page curl belong to that page alone. One large amount sits under a quiet label, with the estimated monthly and yearly cost as smaller supporting amounts. Each payment row has a mark, a name over one quiet line, and an amount at the end.

## Navigation and page structure

On desktop the sidebar opens Home, Activity, Review, Explore and Advisor, followed by planning and account pages. Alerts, Settings and Account sync sit at the bottom. On iPhone the tabs are Home, Activity, Explore and Advisor. Open Review from Home and financial details from Explore.

Home pairs a monthly figure with Calendar and Pace views. On desktop, hold Space while pointing at a day to preview the month through that date. Release to restore the current view. The clock opens a slider for keyboard or pointer control. Escape and window focus loss end Rewind. Preserve Space for focused controls and text entry.

Use three reusable page structures:

| Structure                  | Screens                                                | Composition                                                                                                                                   |
| -------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview                   | Home, Explore, Net worth                               | One leading financial statement, a useful chart or breakdown, and routes into supporting records.                                             |
| Workspace                  | Activity, Review, Accounts, Categories                 | Toolbar, list or table, and a consistent detail surface. Review prioritizes the current decision; Activity prioritizes scanning many records. |
| Planning and configuration | Budgets, Subscriptions, Alerts, Settings, Account sync | Scannable groups, progress or status where relevant, and actions located with their object.                                                   |

Advisor uses the same typography, charts, category marks, and transaction details inside its conversation. A cited amount or transaction opens the same detail experience used elsewhere. Contextual Advisor entry points retain the selected account, category, or period.

## Shared interaction rules

Every actionable object has a clear resting affordance and visible hover, focus, pressed, loading, success, and failure behavior. Essential actions remain available without hover. Use one primary action per decision area.

Clicking an aggregate opens the records that explain it, preserving the displayed period, ownership, category, and inclusion rules. Returning restores the previous filters and position. A chart point exposes the exact value; a supported drill-down opens its corresponding records. Provide keyboard and touch alternatives to hovering.

Reuse the transaction identity row, amount formatting, category picker, owner picker, period selector, filter chips, detail surface, and feedback patterns throughout the app. Different workflows can have different save boundaries: Activity preserves its current immediate category/owner/inclusion edits and explicit Effective Date save; Review commits the decision through Confirm and next. Show unsaved, saving, saved, and failed states accurately.

In Review, keep the queue order stable, offer Skip for the current session, and show completed and remaining counts separately. Skipped items remain unresolved. Advance only after a successful complete decision. An Undo action must restore the committed fields and review state; use the versioned backend receipt and reject an Undo that would overwrite a newer edit. Failed or conflicting writes retain the draft and expose recovery.

Use 100–150ms for pointer feedback and 160–220ms for short detail transitions. Keyboard navigation updates immediately. Keep the detail surface stable as selection changes. The Subscriptions calendar page turn is the one deliberate exception (760ms): a new tap interrupts it, and reduced motion skips it. Honor reduced motion and avoid replaying number animations for unchanged data.

## Financial data and charts

Use the shared formatters for currency, signs, decimals, and dates. Full amounts remain visible in ledgers and details; compact notation is limited to summaries with an accessible exact value. Align amount columns and isolate mixed-direction currency and Hebrew/English strings.

Distinguish comparisons by line style as well as color. Provide accessible values for chart selections and retain the same category colors in lists.

Totals, charts, and lists must describe the same filters and financial scope. Keep Bank Date, Effective Date, and Reporting Date distinct. Do not imply that unavailable values are zero, mix currencies without the established conversion rules, or present uncertain balances as current. Account Refresh Attention, Partial Snapshot, Saved View, and Mutation Conflict retain their meanings in [CONTEXT.md](../CONTEXT.md). Call reusable transaction searches **saved filters**; **Saved View** already names the iPhone snapshot experience.

## Applying the language across the app

| Surface                          | Visible result                                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Home                             | Budget remaining or spending, a Calendar or Pace view, and activity for the selected day.                           |
| Activity                         | Readable full amounts, direct category editing, consistent filters, and details that preserve list context.         |
| Review                           | Compact queue, prominent transaction and category decision, Confirm/Skip, honest progress, and recoverable changes. |
| Explore                          | Consistent period comparison and a clear category → merchant → transaction path.                                    |
| Budgets and Subscriptions        | Comparable progress rows, upcoming charges, clear exceptions, and direct editing.                                   |
| Net worth and asset details      | Strong total and time series, aligned asset/liability rows, and traceable changes.                                  |
| Accounts and Account sync        | Recognizable institutions, balances and refresh timestamps, with account-specific recovery actions.                 |
| Advisor                          | Familiar charts and linked financial evidence, with separate pending and completed action states.                   |
| Categories, Alerts, and Settings | Shared controls, grouped rows, and inline validation with consistent save feedback.                                 |

## Establishing the system in code

Extend the shared tokens in [desktop styles](../desktop-ui/src/styles.css) and the semantic roles in the [iPhone theme](../mobile/src/theme.ts). Keep role names and intent aligned while using native navigation, sheets, focus, and gestures on each platform. Prefer extending the current shared components over a new UI framework or a second component family.

Validate shared components across Home, Activity, and Review together: overview, dense data, and repeated decisions. Cover light/dark and Hebrew/English states, including a narrow desktop window. Update the platform guides alongside behavior changes.

Acceptance covers selection and focus visibility, full monetary values, coherent chart/list filters, draft preservation, loading/error/empty/partial data states, keyboard paths, reduced motion, and mobile text scaling. Use the existing [synthetic QA](development.md#synthetic-ui-qa); keep personal data and exploratory screenshots outside the repository.
