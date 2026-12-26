# Zoho-style leads and contacts: what changed

Branch `claude/serene-wozniak-fu13fv`, as of 26 December 2026. Not merged into `main` yet. The green look is kept everywhere.

## Leads list
- Laid out like Zoho CRM: view picker, Create lead, an Actions menu (import, export, call list, connect website), filters at the side, headings that stay in place.

## One lead
- Buttons on the name's line: Call, WhatsApp, Email, Convert, Edit, Actions, move to the next stage.
- A short summary first, then the next action, all details, notes, activities, appointments and deals.
- Every field is listed; empty ones show a dash and can be hidden. A pencil changes one value in place.
- Address has a map link. Tracking shows what the website or ad sent.
- The related list and the tabs stay in view on a computer. The arrows follow the list the person came from.
- Timeline by day, with filters and an Interactions view (calls and appointments).
- Log a call, Clone lead and Delete lead.

## Create lead
- One Zoho-style form, with company, job title, mobile, second email, website, industry, rating, employees, revenue, address, UTM details and more.
- Each business can add its own fields at `/builder/lead-fields`. A ready-made set is offered at signup when the business describes itself as a clinic. Other businesses get the standard fields only.

## Contacts
- The list and the contact page have the same layout as leads. Search also finds phone numbers and emails.
- Fixed: the export now follows the view and filters on screen.

## Other
- The app opens on a database that does not have update `0059` yet.
- Vercel previews are off for `claude/*` branches. Design skills are not kept in git.

## Database
| Update | For | Test database |
|---|---|---|
| `0057` to `0060` | Files, item prices and stock on bills, business logo, booking turns | Applied by the owner |
| `0061` | New lead details and a business's own fields | Not confirmed yet |

## Not included
- Visit summary, visitor score, Cadences, Social, Desk and Survey from Zoho: nothing in this CRM works behind them.
- The timeline shows old and new values for stage changes only.

## Still to check
- The pages were tested with sample data, not with real leads.
- A full new signup has not been tried.
- The signup browser test needs Supabase settings to run.
