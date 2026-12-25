# Portfolio Entry

## Project title

AI-Powered Inbound Lead Qualification and CRM Routing System

## Project Summary

I designed and built an end-to-end lead qualification workflow that takes an inbound B2B lead from a webhook to a follow-up in the CRM without manual work. Each lead is validated, deduplicated, enriched and scored, then written to HubSpot, assigned to a sales rep and announced in Slack. If the rep does not act before the deadline, the system escalates.

AI is used only where it is strongest: reading the lead's free-text message. Scores, qualification and rep assignment come from deterministic rules, so every decision is explainable and repeatable. Failures are never silent: failed leads are stored in a dead-letter queue, alerted in Slack and replayed. I tested the system with 90 cases and published the results, including the four that failed first time and how I diagnosed and fixed them.

## Short description

An n8n automation that takes inbound B2B leads from a webhook, validates and enriches them, scores them with transparent rules plus an AI intent label, creates the HubSpot records, assigns a sales rep, alerts the team in Slack and escalates leads nobody follows up. Failed leads are kept and can be replayed. Built with the StackedHQ AI automation community.

## Technology stack

n8n, Supabase (PostgreSQL), HubSpot CRM API, Slack API, Gemini API, a company enrichment API, JavaScript, PowerShell, GitHub.

## Business problem

Sales teams that receive leads from forms, ads and email respond slowly, collect duplicate CRM contacts, waste time on poor-quality leads, assign leads inconsistently, work with incomplete company data, and cannot see whether leads were followed up.

## My solution

I built three connected workflows. The first processes each lead from webhook to Slack. The second watches the follow-up deadline and escalates. The third catches failures, stores them in a dead-letter queue and replays them. AI reads the free-text message, and rules decide the score, the qualification and the owner.

## What I am proud of

- **Safe intake.** I save the raw payload first with a unique event id, so repeats and retries do no harm.
- **No duplicates under pressure.** A per-email database lock stops two simultaneous submissions from creating two contacts.
- **AI with guardrails.** Gemini's answer is checked against a fixed schema, and a bad or missing answer sends the lead to human review. A message that tried to hijack the AI was ignored.
- **Recovery that works.** My dead-letter queue and replay recovered four real failed leads after I traced four chained bugs.
- **Honest testing.** 90 test cases (48 live, 34 unit, 8 integration), published with the failures and their causes.

## Links

- GitHub repository: https://github.com/Precious-portfolio/ai-lead-qualification-crm-routing
- Demo video (3 minutes): https://drive.google.com/file/d/1qAz5EdKhpVWFlAoavsYwkiiLA5F1D96t/view?usp=drive_link
- Case study: `case-study/case-study.md` in the repository
- Test report: `tests/test-results.md` in the repository
- Screenshots: `screenshots/` folder in the repository

## Resume bullets

- Designed and built a three-workflow lead qualification system in n8n that connects a webhook, Supabase PostgreSQL, HubSpot CRM, Slack and the Gemini API, covering intake, validation, enrichment, scoring, CRM creation, rep assignment, alerts and SLA escalation.
- Kept AI out of business decisions: wrote deterministic scoring and territory and round-robin routing rules, and validated Gemini's JSON output against a fixed schema with a fallback to human review.
- Prevented duplicate contacts, companies and deals with idempotent intake, a per-email PostgreSQL lock and search-before-create logic, tested under repeated and simultaneous submissions.
- Built a dead-letter queue with replay and Slack alerts, then used it to diagnose and recover four failed leads by tracing four chained bugs in the deal-creation step.
- Wrote and ran 90 test cases (48 live webhook leads, 34 unit tests on JavaScript Code nodes, 8 integration tests) and published the full results, including failures and their root causes.
- Documented the project with an architecture diagram, API contracts, database schema, setup guide, technical case study and a recorded walkthrough.

## Interview talking points

1. **Why rules and not AI for routing?** I wanted every decision to be explainable and repeatable. An AI can answer differently for the same lead, and it can be manipulated by the text it reads.
2. **What went wrong?** Four qualified leads failed at deal creation. My error workflow had kept them, so I traced the four bugs one by one, fixed them, retested and replayed until all four completed.
3. **What would I improve?** Check for an existing deal before creating one, keep the highest score when a lead writes again, sign requests with HMAC and read the business rules from a table.
4. **How do I handle duplicates?** An event id for repeats, a lock for simultaneous requests, and a search that includes secondary email addresses in HubSpot.
