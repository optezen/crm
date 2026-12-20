# Optezen CRM design system

The single source of truth is `src/app/globals.css`. It holds the tokens, with light values first and dark values overriding the same names, and every shared class. Do not add a second stylesheet or write colours in components.

## Colour
The main colour is charcoal (`#2b2c29`, light grey in dark mode) on warm neutral greys. Links in tables and lists are underlined because they share the text colour. There is no blue or purple in the interface. Colour carries meaning. Everything else is neutral.

| Token | Use |
|---|---|
| `--accent` | Primary action, current page, selection |
| `--red` | Late, failed, destructive |
| `--amber` | Needs attention, unsaved |
| `--green` | Done, paid, connected, live |
| `--chart-1` to `--chart-6` | Chart series only |
| `--bg`, `--surface`, `--sunken`, `--line` | Page, card, inset, border |

## Type and spacing
System UI font at 14px. Page title 20px, section title 15px, weight 600. Controls are 34px high, and 44px on phones. Corners are 8px on cards and 6px on controls.

## Building a screen
* Start with `ui/PageHeader`: title, optional one-line description, actions on the right, one primary button.
* Lists of records are tables. Record pages use `.rec`: the work on the left, facts on the right.
* Creating or changing one thing happens in a dialog: `ui/FormDialog` or `ui/OpDialog`.
* Settings editors use `ui/PublishBar`.
* Icons come from `ui/Icon`. Add a path there instead of typing a symbol.

## Writing
* Short labels that say what happens: "New lead", "Record payment".
* Sentence case. No emojis, arrows or symbols as decoration, and no marketing language.
* A description earns its place only if the screen is unclear without it.
* Say plainly when something is off, missing or failed, and what to do next.

## Before shipping
Check light and dark, 1440px and 375px wide, keyboard only, and an employee account. Run `npm run typecheck`, `npm test` and `npm run test:browser`.
