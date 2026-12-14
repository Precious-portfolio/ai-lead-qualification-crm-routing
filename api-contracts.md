# API Contracts

## 1. Inbound lead: POST /webhook/leads

Headers: `Content-Type: application/json`, `X-Signature: <HMAC-SHA256 of the raw body>`

```json
{
  "event_id": "web-000123",
  "source": "website",
  "email": "jane@acme.com",
  "first_name": "Jane",
  "last_name": "Doe",
  "phone": "08031234567",
  "company_name": "Acme Ltd",
  "country": "Nigeria",
  "message": "We need a demo for 50 users."
}
```

Required: `event_id`, `source` (`website`, `ads` or `email`), `email`. Everything else is optional.

| Response | Meaning |
|---|---|
| 202 `{"status":"accepted"}` | Saved, processing starts |
| 200 `{"status":"duplicate"}` | `event_id` already received |
| 400 `{"status":"invalid_request"}` | Bad JSON, or missing `event_id` or valid `source` |
| 401 `{"status":"unauthorized"}` | Wrong signature |

A bad or missing email is still saved, then marked `rejected`.

## 2. AI classification (Gemini output)

```json
{
  "intent": "demo_request",
  "urgency": "high",
  "language": "en",
  "summary": "Wants a demo for 50 users."
}
```

- `intent`: `demo_request`, `pricing`, `general_question`, `support`, `spam`, `unknown`
- `urgency`: `high`, `medium`, `low`
- Any other value or extra field is invalid. If Gemini fails, use `intent: "unknown"` and send the lead to review.
