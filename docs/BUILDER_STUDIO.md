# Builder Studio (visual builders)

One place (`/builder`, `/automations`, `/dashboards`, with a shared tab bar) to configure a business by describing it to Optizen AI, by drag and drop, or by forms. **These are not three systems.** The AI and the editors all read and write the same validated models, through the same database functions:

| Builder | Model | Saved through | Published through |
| --- | --- | --- | --- |
| Automations (list of steps) | `AutomationDefinition` (`lib/automation`) | `automation_save_visual` -> `automation_save_draft` | `automation_publish` |
| Forms | `WorkspaceConfig.objects[].fields[]` | `save_workspace_visual` -> `save_workspace_draft` | `publish_workspace_config` |
| Pipeline | `WorkspaceConfig.pipeline` | same | same |
| Dashboards | `dashboard_save` widgets | `dashboard_save` (version-checked) | n/a (saved = live for its audience) |

Work Mode stays separate and simple: its only new pieces are the lead **Board view** and section headings/help text on custom-module forms.

## Automation editor (`components/studio/WorkflowStudio.tsx`)

* **A list of steps, read from top to bottom**: *When this happens*, an optional *Only if*, then *Do this*, *Then*. Press a step to change it in place; press + to add one at that point; Move up / Move down; Undo and Redo. There is no canvas, zoom, dragging or separate list view.
* Only what the engine can execute can be built: one trigger, an optional single condition group (checked once, before any action), then an ordered list of actions; a delay is the `wait` action. `lib/builder/workflowGraph.ts` is the only place these rules live (`addNode`, `moveInChain`, `graphToDefinition`, `definitionToGraph`, `nodeIssues`, which runs the real `validateAutomation`).
* **Layout is separate metadata** in `automation_layouts` (migration 0017) and never enters the definition. The editor ignores stored positions, so automations drawn on the old canvas open as the same steps in the same order. Steps that an unfinished old canvas left unconnected are listed under "Steps not used yet".
* **Plain words.** `lib/builder/workflowText.ts` is the single source of wording: captions, the summary sentence, and the problem list, with engine `{{tokens}}` shown as field names.
* **Problems.** Grammar problems come from the real validator. The editor also flags a blank condition value (the engine accepts it, but nobody means "equals nothing"). A problem is shown at the top with a "Show me" button, on the step, and on the field. It blocks *Turn on*. *Save for later* keeps unfinished work privately (it cannot run).
* **Try it (no writes).** `lib/automation/preview.ts` is a pure function on sample data the person can edit: no server action, fetch or database call (asserted by tests). Its condition and template logic is tested against the real SQL functions on a 2,700-case corpus. Waits are not slept and nothing is sent.
* **Ask AI** sends a description through the assistant stream; a drafted automation comes back as a *proposal* that opens in this editor, unsaved. If AI is not configured the panel says so.
* **Turn on / Update** always asks first and repeats the summary. "Publish, but keep it off" is in the same box. What it has done is listed below the editor.

## Blueprint editor (`components/studio/BlueprintStudio.tsx`)
* One card per stage, in order, with "Can go to" buttons under it. Press one to set who may do it, what they must do first (note, fields, things to tick off) and what happens next (to-do, message to the team). "From any stage" holds the moves that always show.
* A stage can have a time limit. *Try it* runs the pure `simulateTransition`; nothing is written. The rules are the same `BlueprintDefinition`, checked by `validateBlueprint` in the browser, on the server and in the database.

### Conflicts and AI proposals
* Saves carry an optimistic token (`md5` of the draft + name, or `none`) and the published version the editor was based on. A save from a stale tab, or after a publish elsewhere, is refused (`changed since you opened it`) and nothing is overwritten.
* An AI workflow proposal opens at `/automations/new?proposal=<id>` **unsaved**, validated again, with a banner (and a stale warning if it references a module that no longer exists). Edit it; **Save** creates the draft and marks the proposal `draft_saved`; turning it on marks it `published`. If someone changed the draft after the AI proposal was approved, the proposal's own publish button refuses (`changed after you approved`). Nothing is published without a human pressing Publish.
* Dashboards and module proposals work the same way: dashboard proposals open at `/dashboards/new?proposal=<id>`; module proposals are saved as the workspace draft and open in the Form Builder, which edits that same draft.

## Forms
* Palette of all existing field types (text, number, date, dropdown, checkbox, phone, email, currency), drag or Add. Reorder by drag or Alt+Up/Down. Labels, help text (new `description`, max 200), sections (new `section`, max 40), required, dropdown options, currency, hide/show.
* **Keys are permanent.** New fields get unique keys (also unique against hidden fields); the type of a published field is locked; published fields can be hidden, not removed. Stored values are untouched by any of this (tested: reorder + regroup + relabel + republish leaves `records.data` identical).
* Sections are runs of neighbouring fields with the same `section`. `FormFields` renders the form for **both** Work Mode (new/edit) and the builder preview, so the preview is the real form.
* `description`/`section` are validated in TypeScript (`validateConfig`) and in PostgreSQL (`visual_validate`, wrapped around the previous validator); a corpus test checks they agree.

## Pipeline
* Stage rows with drag/keyboard reorder, colour (`gray|green|blue|amber|red|purple`, display only), and **transition requirements** `requires_assignee` / `requires_summary`, enforced by `crm_set_stage` when a lead moves *into* the stage (lead page, board, automations all go through it). Creating a lead is not blocked.
* **Safe rename / merge / removal.** Stages are keyed by name in leads, so a rename is stored as a **migration plan** `pipeline.stageMoves: [{from,to}]` in the draft. `publish_workspace_config` (replaced in 0017) applies it atomically: leads move, each gets a `stage_changed` activity with `reason: pipeline_migration`, an audit event lists `{from,to,leads}`, and the plan is stripped from the published version so it can never be re-applied. A stage that still holds leads cannot be removed without choosing a target (the editor blocks saving; the database refuses publishing otherwise). Existing activity history is never rewritten.
* **Board view** (`/work/leads/board`): columns in pipeline order with the configured colours, drag a card or use its Move menu; the card moves on screen only after the server accepts it. Only non-personal columns are read. It shows the latest 300 leads (counts are exact) and works for leads only; custom modules do not have a board yet.

## Dashboards
Drag a tile to reorder, drag its corner to resize on the 12-column grid (Alt/Shift+arrows from the keyboard), numeric columns/rows and Move buttons remain in the properties panel. Position is the widget order and size is `w x h`, the fields dashboards already persisted, so layouts from the AI or older editors are identical. Each tile previews through `analytics_run` **as the signed-in user** (a preview can never show more than the user may see); saves go through `dashboard_save` with the existing version check and validation; personal/shared rules are unchanged. On phones the grid collapses to one column.

## Privacy and PDF changes in this release
See `docs/ANALYTICS_AND_PERMISSIONS.md` (contact details, invoice PDFs).

## Not done / limits
* No drag-and-drop between the board and custom modules, no per-stage automation triggers, no branching in automations.
* Browser coverage: `npm run test:browser` drives the real automation and blueprint editors (steps, keyboard, summary, validation, Try it, Ask AI with a *mocked* network, phone, axe) on sample data; `tests/e2e/automation-builder.staging.mjs` drives the automation editor with real sessions against staging. The form, pipeline and dashboard builders still have no browser tests.
