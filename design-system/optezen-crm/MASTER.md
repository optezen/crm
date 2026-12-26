# Optezen CRM design system

The single source of truth is `src/app/globals.css`. It holds the tokens, with light values first and dark values overriding the same names, and every shared class. Do not add a second stylesheet or write colours in components.

## Who it is for
Someone who has never used a CRM. A screen should be clear without training: big buttons, everyday words, one thing to do next. Put rarely used things behind "More" or a fold-out.

## Colour
White cards on a pale blue page, navy text, and bright blue (`--accent`) with white text for the main button and the current page. There is no purple.

Each area has one shade of blue and one picture, so people can find it without reading: `ui/look.ts` holds the map, `ui/Icon` has the `Tile` that shows it.

| Tone | Used for |
|---|---|
| `sky` | Leads, people |
| `cyan` | Calls, messages |
| `navy` | To-do |
| `aqua` | Appointments, waiting |
| `steel` | Contacts, checks |
| `blue` | Home, deals, automations |

Results use their own tiles: `good` (green), `bad` (red) and `wait` (orange), for example on the call list. Status colours are separate: `--red` late, failed or destructive; `--amber` needs attention or not saved; `--green` done, paid, on. `--chart-1` to `--chart-6` are for charts only. Never rely on colour alone: a status always has a word too.

## Type and spacing
System UI font. On a computer sizes are compact: 14px text, 36px controls, 12px card corners (the `min-width:861px` block in `globals.css`). On a phone text is 16px, controls are at least 44px high and cards have 16px corners. Motion is short (`--ease`) and off for people who ask for reduced motion.

## Building a screen
* Start with `ui/PageHeader`: title, optional one-line description, actions on the right, one primary button.
* Lists of records are tables. Record pages use `.rec`: the work on the left, facts on the right.
* Creating or changing one thing happens in a dialog: `ui/FormDialog` or `ui/OpDialog`.
* Settings editors use `ui/PublishBar`.
* Icons come from `ui/Icon`. Add a path there instead of typing a symbol.

## Writing
* Everyday words: "to-do" not "task", "who" not "assignee", "on" not "enabled".
* Short labels that say what happens: "New lead", "Turn on", "Try it".
* Sentence case. No emojis, arrows or symbols as decoration, and no marketing language.
* A description earns its place only if the screen is unclear without it.
* Say plainly when something is off, missing or failed, and what to do next.

## Before shipping
Check light and dark, 1440px and 375px wide, keyboard only, and an employee account. Run `npm run typecheck`, `npm test` and `npm run test:browser`.

## Home and side menu

- The side menu is dark navy in both themes (`.side` redefines the colour tokens) with plain line icons. Everyday screens come first, then "Your CRM", "Money and stock", "Set up" (people who can build), the customer's own lists, then More. The Optezen mark is on top with the business in its own box under it. A count on a link means work waiting for this person.
- Home greets by name, then the ask bar (only when AI is connected), then four numbers (`.num-tiles`), then "Contact today", then "Late" (`.work-table`), then everything else. Managers can switch between Everyone and Only me.
- On phones each `.work-table` row becomes a small card, so Call and Done are always visible.
- A number that could not be read says "Not available", never 0.

## Everyday screens

- People are shown with `Avatar` (initials, a blue shade picked from the name).
- Board (`.kb`): a solid heading per stage, light to dark blue unless the customer chose a colour. Cards never show a phone number or email.
- Lead list (`LeadHead`, `ViewPicker`, `LeadFilterBar`, `LeadsTable`, all under `.zl`): laid out like Zoho CRM. The view name opens the list of views; Create lead and Actions sit on the right. On a computer the filter panel and the table fill the window and scroll on their own. Ticking a filter opens its choices, unticking clears it.
- Lead (`LeadView`, `LeadActions`, `RecordPager`, `LeadLayoutShell`): laid out like Zoho CRM. The name and every button share one line, with the less used ones under Actions; the stage is below. A slim related list on the left jumps to the sections; details come first, then the next action, notes and activities. The full history is the Timeline tab. The arrows step through the list the person came from. People can move and hide sections, so never assume where one is.
- Lead details: every field is listed, empty ones as a dash that can be hidden. `LeadValue` puts a pencil on a value to change just that one. The Timeline tab is `LeadHistory`: by day, in the business's time zone.
- Lead form (`LeadForm`, `LeadFields`, `.zf`): laid out like Zoho CRM, names beside the fields in two columns, Save always in view. The same fields are used to change a lead. A business's own fields come from Lead fields in Settings; ready-made sets are data in `config/lead-field-sets.json`.
- Contacts (`ContactHead`, `ViewPicker`, `ListFilters boxed`, `ContactsTable`; one contact is `ContactView`): the same two layouts as leads. Page, links and export read the address through `lib/crm/contact-list.ts`.
- Bills (`BillsView`): list on the left, the open bill on the right. Under 1180px only one shows at a time.
- Stock (`StockView`): the three numbers on top are also the filters.
- Blueprint (`BlueprintStudio`): the whole process as a still picture on top (`.bmap`, laid out by `lib/builder/blueprintMap.ts`), the list of stages and the one being changed below (`.bx`). Stages that share a goal curve around it; otherwise they run in rows that wrap. Every move is drawn with its name, a move that stays in its stage sits in a strip under it, and lost leads sit in one bar that lists where they come from: never leave a move out without saying so. Never scroll it sideways. On a phone there is no picture: the list, then the stage.
- Voice setup (`.vo`, `src/app/onboarding/VoiceOnboarding.tsx`): navy side shows what AI understood, talking or typing on the right. Always say truthfully where the sound goes.
