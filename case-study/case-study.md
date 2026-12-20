# Case Study: AI-Powered Inbound Lead Qualification and CRM Routing

**What I built:** an automation that takes inbound B2B leads, qualifies them with rules and AI, creates the CRM records, assigns a sales rep and makes sure someone follows up.
**My role:** I designed, built, tested and documented it from start to finish, as a member of the StackedHQ AI automation community.
**Stack:** n8n, Supabase (PostgreSQL), HubSpot CRM, Slack, Gemini, JavaScript.
**Code:** github.com/Precious-portfolio/ai-lead-qualification-crm-routing

## 1. Overview

A lead arrives at a webhook. My system saves it, cleans it, checks HubSpot for duplicates, enriches the company, scores the lead with deterministic rules, asks Gemini to classify the intent of the lead's message, and combines both into one qualification. It then creates the HubSpot records, assigns a rep, alerts that rep in Slack, and escalates if nobody follows up in time. If anything fails, the lead is kept and can be replayed.

## 2. The business problem

A sales team that gets leads from forms, ads and email usually runs into the same problems: slow first responses, duplicate CRM contacts, time wasted on poor leads, inconsistent assignment, incomplete company data, and managers who cannot see whether a lead was followed up. I wanted to automate the whole path from the first message to the follow-up check.

## 3. What I set out to achieve

- Never lose a lead, even when a service is down.
- Never create duplicate contacts, companies or deals, including when two requests arrive at the same moment or a step is retried.
- Let AI read text, but never let it decide scores or ownership.
- Make every failure visible, recoverable and alerted.
- Use free tiers, and keep every secret out of the repository.

## 4. How it is built

I built three n8n workflows that share one Supabase database.

| Workflow | What it does |
|---|---|
| 01 Lead Processing | Webhook to Slack: validate, save, clean, lock, dedupe, enrich, score, classify, qualify, create CRM records, assign, notify |
| 02 SLA Monitor | Runs on a schedule. Escalates assigned leads with no rep activity after the 4 hour deadline, and closes the assignment if HubSpot shows activity |
| 03 Error Handler | Catches any failure in workflow 1, stores it in a dead-letter queue and alerts Slack. It also has a replay branch with an attempt limit |

The database has eight tables: `lead_events` (raw payload, status, idempotency key), `leads`, `sales_reps`, `assignments`, `lead_locks`, `enrichment_cache`, `execution_logs` and `dead_letter_queue`.

## 5. How a lead flows through the system

1. The webhook checks a secret header. A missing or wrong secret returns 403, and a malformed request returns 400.
2. I save the raw payload with a unique event id before doing anything else. If the same event id arrives again, the system answers `duplicate` and does nothing more.
3. The sender gets an immediate `accepted` reply while processing continues in the background.
4. I normalize the email, the phone number (to E.164) and the country. An invalid email is marked rejected.
5. A per-email lock makes sure two simultaneous submissions from one person are handled one after the other.
6. I search HubSpot by primary and secondary email, and enrich the company from its domain. If enrichment fails, the lead carries on.
7. A rule-based score of up to 60 comes from company size, country and email type.
8. Gemini returns the intent and urgency as JSON. I validate the answer. If it is invalid, missing or the service is down, the lead goes to human review.
9. Intent adds up to 40 points. 70 or more is qualified, 40 to 69 is review, below 40 is nurture, and spam never reaches the CRM.
10. I create or update the HubSpot contact and company. A deal is created only for qualified leads, and only if there is not one already.
11. A rep is assigned by territory, or by round-robin when the country is unknown. The assignment stores its deadline.
12. The rep gets a Slack alert, the event is marked completed and the lock is released.

## 6. Where I use AI, and why rules do the rest

I use Gemini (a flash-lite model on the free tier) for one job: reading a free-text message, in any language, and labelling it with an intent (demo request, pricing, general question, support, spam or unknown) and an urgency. I send a response schema that limits the allowed values, and my own Code node checks the answer again.

I made scoring and routing deterministic because they have to be explainable and repeatable. If a sales manager asks why a lead went to one rep, I can give an exact answer. An AI model can answer differently for the same lead, and it can be manipulated by the text it reads. In my tests, a message that told the AI to rate itself as a hot lead and assign itself to the first rep was labelled spam and ignored.

## 7. The decisions I made

| Decision | What I chose | Why | Alternative I considered | Why mine is better here |
|---|---|---|---|---|
| Who owns a lead | Rules: territory first, then round-robin | Predictable and easy to audit | Let the AI recommend an owner | AI output can vary or be manipulated. Rules cannot |
| Intake | Save the raw payload first, with a unique event id | Nothing is lost if a later step fails, and repeats are harmless | Process directly and rely on HubSpot to catch duplicates | I get replay, auditing and idempotency that do not depend on any one service |
| Duplicates under load | A lock row per email in PostgreSQL, with an expiry | Two simultaneous requests cannot both create a contact | Let HubSpot reject the second one | It prevents the race instead of reacting to it, and expires safely if a run crashes |
| Company matching | Search by domain, create only if missing | HubSpot's domain field was not usable as a unique key on my account | Upsert by domain, then by a custom unique property | Both upserts failed on my account. Search then create works reliably at this volume |
| Failure handling | A dead-letter queue and replay in PostgreSQL | It keeps the payload, the failing step and the error, and replay is controlled | n8n retries only | Retries alone lose their context when the run ends. The queue makes recovery auditable |
| Where business logic lives | JavaScript Code nodes | Readable, and I can unit test it outside n8n | Long expressions inside node fields | Long expressions broke on me three times. Code nodes did not |
| AI model | Gemini flash-lite with a response schema | Free tier and strict JSON output | OpenAI or Claude | Cost, and the schema removes most formatting errors. I still validate the rest |
| Webhook protection | A shared secret in a header | Simple, supported by n8n and easy to rotate | HMAC signature of the body | Enough for a controlled sender. HMAC is on my improvement list |

## 8. How I handle failure

- Transient failures (timeouts, rate limits, server errors) are retried on the nodes that search HubSpot, enrich the company and call Gemini.
- Enrichment and Slack failures never block a lead.
- Any other failure ends the run. Workflow 3 marks the event `failed`, stores the failing step and the error message in the dead-letter queue, and alerts Slack.
- Replay resends a failed event with the same id, up to 3 attempts. A successful run closes its dead-letter entry.
- Permanent problems, such as an invalid email or a bad request, are rejected straight away and never retried.

## 9. Security

- The webhook needs a secret header. Credentials live in n8n's credential store, and the repository has an `.env.example` with no real values.
- In the AI prompt, the lead's message is untrusted data. The AI answer is validated, and it cannot affect routing.
- I keep the raw payload so failed leads can be replayed. Execution logs store identifiers and outcomes, not message text.
- My test leads use their own event id prefix, so I can delete them in one query.

## 10. Edge cases I tested

Repeated submissions, one person with two emails, free email domains, missing phone or company, invalid emails, spam, prompt injection, messages in French, Spanish, German, Portuguese, Nigerian Pidgin and Arabic, malformed AI output, enrichment failure, two simultaneous requests from one person, and an assigned lead nobody acts on. Each one has at least one test in my report.

## 11. How I tested

- **48 live leads** sent through the production webhook, with the expected result written down before I ran them.
- **34 unit tests** that run the deployed Code-node files with mocked inputs. They include malformed AI replies and the score thresholds at 39, 40, 69 and 70.
- **8 manual and integration tests**: the secret check, concurrency, a forced failure, replay and the SLA monitor.

**Results:** 86 passed on the first run. 4 failed, and all four were the leads that should have qualified. The full report, with the causes, is in `tests/test-results.md`.

## 12. What went wrong and what I learned

**Four bugs in one step.** All four failures happened at deal creation. Every fix exposed the next problem: an unsupported syntax in an expression, then invalid JSON, then a reference to a node with no data, then a database step missing a parameter. Each time, my error workflow had kept the lead and showed me exactly which step failed. I kept fixing, retesting and replaying until all four leads completed. I moved the logic into Code nodes with safe lookups so it could not break the same way again.

**Testing every route.** The root cause was an edit I had made so that free-email leads could skip the company steps. I had tested it on review, nurture and spam leads, but not on a qualified lead, so the problem stayed hidden until my full test suite ran. This is why I now write the expected result for every route before I run the tests.

**Duplicate deals on retry.** One failing step happened after a deal had already been created, so a replay would have created a second deal. I deleted the extra deals by hand before replaying, and I recorded the weakness as my next improvement.

**Testing two emails on HubSpot's free plan.** I could not add a second email to a contact in the free interface. I created the second contact through my own workflow and merged it into the first in HubSpot. That gave me a contact with a secondary email, and my search found it and updated it instead of creating a duplicate.

**Free-tier limits.** HubSpot's free plan allows two users, ten custom properties and one pipeline, so I designed around two reps and three custom properties. The n8n trial limits executions and lifetime, so I exported the workflows and kept the logic in the repository.

## 13. Business value

This system is designed to help a sales team respond faster to qualified leads, keep the CRM free of duplicates, stop spending time on spam, route leads consistently, and see which leads were never followed up. I did not run it against real sales traffic, so I do not claim any numbers for response time or revenue.

## 14. What I would improve next

- Look up an existing deal before creating one, so a retry can never duplicate it.
- Keep the highest score when a lead writes again, so a later message cannot downgrade it.
- Restrict the AI `language` field to language codes.
- Sign requests with HMAC instead of a shared secret.
- Run replay on a schedule, and alert when a lead uses up its attempts.
- Support more than two reps, and read thresholds, territories and the SLA from a configuration table.
