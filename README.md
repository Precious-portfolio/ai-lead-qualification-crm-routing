# AI-Powered Inbound Lead Qualification and CRM Routing System

An automation that takes inbound B2B leads from a webhook, cleans and validates them, enriches the company, scores the lead with deterministic rules plus an AI intent label, creates the HubSpot records, assigns a sales rep, alerts the team in Slack, and escalates leads nobody follows up. Failed leads are preserved and can be replayed.
**Demo video:** [Watch the 3-minute walkthrough](https://drive.google.com/file/d/1qAz5EdKhpVWFlAoavsYwkiiLA5F1D96t/view?usp=drive_link)

Built with n8n, Supabase (PostgreSQL), HubSpot CRM, Slack and Gemini, as a member of the StackedHQ AI automation community.

## The problem

A sales team that receives leads from forms, ads and email typically suffers from slow responses, duplicate contacts, wasted time on poor-quality leads, inconsistent assignment, incomplete company data, and no way for managers to see whether leads get follow-up. This project automates intake, validation, qualification, enrichment, scoring, CRM creation, assignment, notification and SLA monitoring.

## Design principle

**Rules decide scores and owners. AI only reads free text.** Gemini classifies the intent and urgency of a lead's message into a fixed JSON schema. A Code node validates that answer. The score, the qualification and the rep assignment are all computed by deterministic rules, so the AI can never choose who owns a lead.

## Architecture

```mermaid
flowchart TD
    A[Webhook with secret header] --> B{Valid request?}
    B -- no --> B1[400 invalid_request]
    B -- yes --> C[Save raw payload to Supabase]
    C --> D{New event?}
    D -- duplicate --> D1[200 duplicate]
    D -- new --> E[202 accepted]
    E --> F[Normalize email, phone E.164, country]
    F --> G{Email valid?}
    G -- no --> G1[Mark rejected]
    G -- yes --> H[Acquire per-email lock]
    H --> I[Find contact in HubSpot]
    I --> J[Enrich company by domain]
    J --> K[Firmographic score, max 60]
    K --> L[Gemini intent and urgency as JSON]
    L --> M[Validate AI answer and qualify]
    M --> N[Save lead]
    N --> O{Spam?}
    O -- yes --> Z[Mark completed]
    O -- no --> P{Qualified or review?}
    P -- yes --> Q[Assign rep: territory, else round-robin]
    P -- no, nurture --> R
    Q --> R[Create or update HubSpot contact and company]
    R --> S{Qualified?}
    S -- yes --> T[Create deal and associations]
    S -- no --> U
    T --> U[Slack alert to assigned rep]
    U --> Z
    Z --> Y[Release lock]
```

Three n8n workflows:

| Workflow | Purpose |
|---|---|
| `01 - Lead Processing` | Everything above, from webhook to Slack |
| `02 - SLA Monitor` | Runs on a schedule, escalates assigned leads with no rep activity inside the SLA, closes the assignment when HubSpot shows activity |
| `03 - Error Handler` | Error trigger that marks the event failed, writes it to the dead-letter queue and alerts Slack; plus a replay branch that resends failed events (maximum 3 attempts) |

## Scoring and routing

Total score is 100 points: company size 30, country 20, business email 10, AI intent 40.

| Qualification | Rule |
|---|---|
| qualified | total 70 or more; a HubSpot deal is created |
| review | total 40 to 69, or the AI answer was invalid or unavailable |
| nurture | total below 40; contact created, no owner, no alert |
| spam | AI labels the message as spam; no CRM records |

Territory routing: Africa and Europe go to Rep A, other known countries to Rep B, unknown country alternates between reps (round-robin). The SLA is 4 hours.

## Reliability and security

- Original payload saved before any processing, with a unique `event_id` for idempotency.
- Per-email lock so two simultaneous submissions from one person never create duplicates.
- Retries on external calls, failed events kept in a dead-letter queue, replay with an attempt limit.
- Webhook protected by a secret header; credentials stored in n8n, none in this repository.
- The lead message is treated as untrusted data in the AI prompt; the AI output is validated against a fixed schema and cannot influence routing.
- Enrichment or AI failure never stops a lead; it falls back to missing company data or the review queue.

## Repository layout

| Folder | Contents |
|---|---|
| `workflows/` | Exported n8n workflows (import them into n8n) |
| `database/` | SQL migration for the Supabase schema |
| `src/` | The JavaScript used in n8n Code nodes |
| `tests/` | Unit tests, the live test runner, the results export query and the test report |
| `test-data/` | The 48 live test leads with their expected results |
| `docs/` | API contracts |
| `screenshots/` | Evidence of the running system |

## Setup

1. Create a Supabase project and run `database/001_initial_schema.sql` in the SQL editor.
2. Insert your sales reps into `sales_reps` (name, email, territory, HubSpot owner id).
3. In HubSpot, create a service key with contacts, companies, deals and owners scopes, and three contact properties: `lead_score` (number), `lead_qualification` and `lead_intent` (text).
4. Create a Slack app with `chat:write` and `chat:write.public`, and a channel for alerts.
5. Get API keys for the enrichment API (The Companies API) and Gemini.
6. In n8n, create the credentials listed in `.env.example`, import the three workflows from `workflows/`, assign the credentials, set Workflow 3 as the error workflow of Workflow 1, and publish Workflow 1.
7. Send a test lead:

```powershell
Invoke-RestMethod -Method Post -Uri "<your-webhook-url>/webhook/leads" -Headers @{"X-Webhook-Secret"="<secret>"} -ContentType "application/json" -Body '{"event_id":"demo-001","source":"website","email":"jane@example.com","country":"Nigeria","message":"We need a demo this week."}'
```

## Testing

90 test cases: 48 live leads through the webhook, 34 unit tests on the Code nodes, 8 manual and integration tests. 86 passed on the first run and 4 failed, then were fixed and recovered by replay. The full results, including the failures and what caused them, are in [`tests/test-results.md`](tests/test-results.md).

Run the unit tests: `node tests/unit-tests.js`

## Limitations and next steps

- A failure between two CRM steps can duplicate a deal on retry; the next change is to look up an existing deal before creating one.
- A later low-intent message can overwrite a lead's stored qualification; the next change is to keep the highest score.
- The enrichment API used here is a limited free tier.
- Replay is started manually; it could run on a schedule.
- HubSpot's free plan limits the number of users, contacts and custom properties; the design uses two reps and three custom properties to fit.
