# Optezen CRM — Living Product Manual

*Continuously updated as new modules and capabilities are built.*

---

## 1. AI Paragraph Onboarding (`/onboarding`)
When a new enterprise signs in for the first time, they enter their **Business Name** and a **up to 700-word description** of their business, team structure, and CRM expectations (e.g., Salon, Spa, Health Clinic, B2B Agency, Real Estate).
- **Gemini AI Architect** reads the paragraph and automatically designs:
  - Tailored **Lead Pipeline Stages**
  - **Custom Modules & Fields** (e.g., Patients/Treatments for a Clinic, Bookings/Packages for a Salon)
  - A live **Process Blueprint** (state machine + Before/During/After rules + SLAs)
  - Recommended **Automations & Dashboards**
- Clicking **Launch My Optezen CRM** atomically provisions the workspace, publishes the configuration, and enables the Process Blueprint in one click.

---

## 2. Work Mode (Left Sidebar → `WORK`)
- **Home (`/work`)**: Personal daily workqueue — today’s follow-ups, overdue backlog, assigned leads, and in-app notifications.
- **Leads (`/work/leads` & `/work/leads/board`)**:
  - Incoming prospects with automatic phone/email deduplication and role-based visibility.
  - **Kanban Board** (`/work/leads/board`) + **List View** with search & stage filters.
  - **Lead Detail (`/work/leads/[id]`)**:
    - **Guided Blueprint Transition Bar** (when a Blueprint is active) — shows only allowed transitions for your role and opens a guided drawer for mandatory fields, checklists, and notes.
    - **1-Click Macros** (`⚡ No Answer`, `⚡ Left Voicemail`, `⚡ Send Pricing`) — logs a note and schedules a follow-up task in 1 click.
    - **Convert to Deal** — atomically converts a Lead into an **Account (Company)** + **Deal** while preserving the Contact and full timeline history.
- **Contacts (`/work/contacts`)**: Unified people directory with 1-click **Call**, **WhatsApp**, and **Email** actions.
- **Accounts (`/work/accounts`)**: Company/organization directory linked to contacts and deals.
- **Deals (`/work/deals`)**: Visual **Kanban + List** sales pipeline (`Qualification → Discovery → Proposal → Negotiation → Closed Won / Closed Lost`) with win probability and live **Weighted Revenue Forecast**.
- **Follow-ups (`/tasks`)**: All open and completed follow-up tasks across your leads, sorted by due date with overdue badges.

---

## 3. Insights (Left Sidebar → `INSIGHTS`)
- **Dashboards (`/dashboards`)**: Drag-and-drop 12-column analytics dashboards built from real workspace data (respects each user’s role permissions).
- **Reports (`/reports`)**: Ready-made and custom reports with CSV export.

---

## 4. Customize Workspace (Left Sidebar → `Customize workspace ▾`)
- **Overview (`/builder/home`)**: High-level status of your workspace configuration.
- **Modules (`/builder`) & Forms (`/builder/forms`)**: Create custom modules and typed fields (Text, Number, Date, Dropdown, Checkbox, Phone, Email, Currency), preview forms, publish immutable revisions, and roll back safely.
- **Pipeline (`/builder/pipeline`)**: Edit lead stages, colors, and safe stage migrations.
- **Blueprints (`/builder/blueprints`)**: Canva-style drag-and-drop state machine with **Before / During / After** transition rules, **▶ Simulate** dry-run tester, and **✨ Gemini AI Builder** (talk to AI to add/connect/edit stages live).
- **Automations (`/automations`)**: Visual trigger → condition → action workflow canvas with plain-English summaries and dry-run preview.
- **Schedules (`/builder/schedules`)**: Recurring (Hourly/Daily/Weekly) and Date-Field workflows with **`IF / ELSE IF / ELSE`** conditional branching and AI drafting.
- **Cadences (`/builder/cadences`)**: Multi-day follow-up sequences (Email, WhatsApp, Call Task, SMS) that auto-stop when a lead changes stage.
- **Connections (`/builder/connections`)**: Website Forms, Meta Lead Ads, WhatsApp, and payment integrations.
- **Operations (`/builder/operations`)**: Live health & queue status for background workers.
- **Team & Roles (`/team`, `/team/roles`)**: Invite team members, manage roles (Owner, Admin, Manager, Employee), branches, and permissions.
- **AI Settings (`/settings/ai`)**: Owner-only AI provider status, usage, and limits.

---

## 5. Productivity & Notifications (`Top Bar` & `YOU`)
- **`+ Quick Create`**: 1-click dropdown in the top header to create a Lead, Deal, Account, Blueprint, or Schedule from anywhere.
- **`Go to... ⌘K` (Command Palette)**: Jump to any page or module in 2 keystrokes.
- **`Ask Optezen ⌘/`**: Workspace AI assistant for querying real data and drafting configurations.
- **Notifications (`/notifications`)**: In-app alerts for lead assignments, overdue follow-ups, and automation notifications.


---

## 6. Call Logging, CSV Exports & Developer Hub (Added in Migration `0042`)
- **Call Logs (`/work/calls`)**: Log inbound and outbound calls with phone number, duration, outcome (`Answered`, `Meeting Booked`, `No Answer`, `Voicemail`, `Busy`, `Wrong Number`), and notes — automatically appended to the Lead Timeline when linked.
- **1-Click CSV Exports (`/api/export/[module]`)**: Safe formula-neutralized CSV downloads available directly from **Contacts**, **Accounts**, **Deals**, and **Call Logs**.
- **API Keys & Outgoing Webhooks (`/builder/api`)**: Owner/admin developer hub to generate SHA-256 hashed API keys (one-time secret reveal), revoke keys, and manage HTTPS outgoing webhooks.


---

## 7. High-Volume Sales Engine (Added in Migration `0044`)
Built for **4–5 reps managing 6,000–7,000+ leads** across any industry:
- **Power Calling Queue (`/work/leads/queue`)**: Serves 1 lead at a time sorted by **Lead Score (0–100)** and fewest call attempts. Reps click **Call Attempt 1 / 2 / 3**, **Connected**, **Interested**, or **Not Interested** to log the call, update score, schedule a follow-up task, fire `blueprint.transitioned`, and load the next lead instantly.
- **Blueprint → Delayed Workflows**: Automations (`/automations`) can now trigger directly on **`blueprint.transitioned`** (e.g., *When a lead moves to `Connected` → Wait 2 days → Send WhatsApp / Create follow-up task*).
