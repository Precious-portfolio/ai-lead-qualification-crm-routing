// tests/unit-tests.js : runs the three n8n Code-node files exactly as deployed, with mocked n8n inputs.
// Run:  node unit-tests.js
const fs = require('fs');
const path = require('path');

function runNode(file, nodes, input) {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8');
  const $ = (name) => {
    if (!(name in nodes)) throw new Error('Node not found: ' + name);
    return { first: () => ({ json: nodes[name] }), isExecuted: true };
  };
  const $input = { first: () => ({ json: input }) };
  const fn = new Function('$', '$input', code);
  return fn($, $input)[0].json;
}

const normalize = (body) => runNode('normalize-lead.js', { Webhook: { body } }, {});
const score = (lead, enrichment) => runNode('score-firmographic.js', { 'Normalize Lead': lead }, enrichment);
const validate = (firmographicScore, aiResponse, extra = {}) =>
  runNode('validate-ai-and-qualify.js', { 'Firmographic Score': { event_id: 'U', email: 'u@x.com', firmographic_score: firmographicScore, ...extra } }, aiResponse);

const aiText = (obj) => ({ candidates: [{ content: { parts: [{ text: typeof obj === 'string' ? obj : JSON.stringify(obj) }] } }] });
const good = (intent, urgency) => aiText({ intent, urgency, language: 'en', summary: 'ok' });
const baseLead = { email: 'a@acme.com', is_free_email: false, country_code: 'NG' };

const tests = [];
function t(id, scenario, input, expected, fn) {
  tests.push({ id, scenario, input, expected, fn });
}

// ---- Normalization ----
t('U-01', 'Email with spaces and capitals', '"  Mary@Acme.COM "', 'email mary@acme.com, valid',
  () => { const r = normalize({ event_id: 'e', source: 'website', email: '  Mary@Acme.COM ' }); return [r.email === 'mary@acme.com' && r.email_valid === true, `${r.email}, valid=${r.email_valid}`]; });
t('U-02', 'Invalid email format', '"not-an-email"', 'email_valid false',
  () => { const r = normalize({ email: 'not-an-email' }); return [r.email_valid === false, `valid=${r.email_valid}`]; });
t('U-03', 'Nigerian local phone to E.164', '08031234567, Nigeria', '+2348031234567',
  () => { const r = normalize({ email: 'a@b.co', phone: '08031234567', country: 'Nigeria' }); return [r.phone_e164 === '+2348031234567', r.phone_e164]; });
t('U-04', 'Phone already in international format', '+442071234567', '+442071234567',
  () => { const r = normalize({ email: 'a@b.co', phone: '+442071234567', country: 'United Kingdom' }); return [r.phone_e164 === '+442071234567', r.phone_e164]; });
t('U-05', 'US 10-digit phone', '4155551234, United States', '+14155551234',
  () => { const r = normalize({ email: 'a@b.co', phone: '4155551234', country: 'United States' }); return [r.phone_e164 === '+14155551234', r.phone_e164]; });
t('U-06', 'Garbage phone is dropped', '"abc123"', 'phone_e164 null',
  () => { const r = normalize({ email: 'a@b.co', phone: 'abc123', country: 'Nigeria' }); return [r.phone_e164 === null, String(r.phone_e164)]; });
t('U-07', 'Unknown country becomes null', '"Narnia"', 'country_code null',
  () => { const r = normalize({ email: 'a@b.co', country: 'Narnia' }); return [r.country_code === null, String(r.country_code)]; });
t('U-08', 'Free email has no company domain', 'x@gmail.com', 'is_free_email true, company_domain null',
  () => { const r = normalize({ email: 'x@gmail.com' }); return [r.is_free_email === true && r.company_domain === null, `free=${r.is_free_email}, domain=${r.company_domain}`]; });
t('U-09', 'Very long message is truncated', '5000 characters', 'message length 2000',
  () => { const r = normalize({ email: 'a@b.co', message: 'x'.repeat(5000) }); return [r.message.length === 2000, String(r.message.length)]; });
t('U-10', 'Country alias "uk"', '"uk"', 'GB',
  () => { const r = normalize({ email: 'a@b.co', country: 'uk' }); return [r.country_code === 'GB', r.country_code]; });

// ---- Firmographic scoring: company size bands ----
const sizeCase = (id, employees, expectedPts) =>
  t(id, `Company size ${employees} employees`, `totalEmployeesExact ${employees}`, `size points ${expectedPts}`,
    () => { const r = score(baseLead, { about: { totalEmployeesExact: employees } }); return [r.score_size === expectedPts, `size points ${r.score_size}`]; });
sizeCase('U-11', 5, 10);
sizeCase('U-12', 50, 30);
sizeCase('U-13', 300, 30);
sizeCase('U-14', 2000, 20);
sizeCase('U-15', 20000, 15);
t('U-16', 'Size given as a range', 'totalEmployees "1k-5k"', 'size points 20',
  () => { const r = score(baseLead, { about: { totalEmployees: '1k-5k' } }); return [r.score_size === 20, `size points ${r.score_size}`]; });
t('U-17', 'Enrichment failed (HTTP error object)', '{error: ...}', 'size 0, enrichment_status missing',
  () => { const r = score(baseLead, { error: { message: 'Not found' } }); return [r.score_size === 0 && r.enrichment_status === 'missing', `size ${r.score_size}, ${r.enrichment_status}`]; });
t('U-18', 'Core market country', 'NG', 'country points 20',
  () => { const r = score({ ...baseLead, country_code: 'NG' }, {}); return [r.score_country === 20, `${r.score_country}`]; });
t('U-19', 'Non-core country', 'US', 'country points 10',
  () => { const r = score({ ...baseLead, country_code: 'US' }, {}); return [r.score_country === 10, `${r.score_country}`]; });
t('U-20', 'Free email gets no email points', 'is_free_email true', 'email points 0',
  () => { const r = score({ ...baseLead, is_free_email: true }, {}); return [r.score_email === 0, `${r.score_email}`]; });

// ---- AI validation and qualification ----
t('U-21', 'Valid AI answer, strong lead', 'demo_request/high, firmographic 35', 'total 75, qualified, ai ok',
  () => { const r = validate(35, good('demo_request', 'high')); return [r.total_score === 75 && r.qualification === 'qualified' && r.ai_status === 'ok', `${r.total_score}, ${r.qualification}, ${r.ai_status}`]; });
t('U-22', 'Malformed JSON from the AI', '"{intent: demo,"', 'ai failed, review',
  () => { const r = validate(60, aiText('{intent: demo,')); return [r.ai_status === 'failed' && r.qualification === 'review', `${r.ai_status}, ${r.qualification}`]; });
t('U-23', 'AI returns an intent outside the list', 'intent "hack"', 'ai failed, review',
  () => { const r = validate(60, aiText({ intent: 'hack', urgency: 'high', language: 'en', summary: 's' })); return [r.ai_status === 'failed' && r.qualification === 'review', `${r.ai_status}, ${r.qualification}`]; });
t('U-24', 'AI returns an urgency outside the list', 'urgency "urgent"', 'ai failed, review',
  () => { const r = validate(60, aiText({ intent: 'demo_request', urgency: 'urgent', language: 'en', summary: 's' })); return [r.ai_status === 'failed' && r.qualification === 'review', `${r.ai_status}, ${r.qualification}`]; });
t('U-25', 'AI answer missing required fields', 'no summary', 'ai failed, review',
  () => { const r = validate(60, aiText({ intent: 'demo_request', urgency: 'high', language: 'en' })); return [r.ai_status === 'failed' && r.qualification === 'review', `${r.ai_status}, ${r.qualification}`]; });
t('U-26', 'AI response has no candidates', '{}', 'ai failed, review',
  () => { const r = validate(60, {}); return [r.ai_status === 'failed' && r.qualification === 'review', `${r.ai_status}, ${r.qualification}`]; });
t('U-27', 'AI service error object (outage or rate limit)', '{error: {code: 429}}', 'ai failed, review',
  () => { const r = validate(10, { error: { code: 429, message: 'rate limited' } }); return [r.ai_status === 'failed' && r.qualification === 'review', `${r.ai_status}, ${r.qualification}`]; });
t('U-28', 'AI labels the lead as spam', 'intent spam', 'qualification spam',
  () => { const r = validate(60, good('spam', 'low')); return [r.qualification === 'spam', r.qualification]; });
t('U-29', 'Injected extra field cannot pick the rep', 'AI adds rep "A" and qualification "qualified"', 'extra fields ignored',
  () => { const r = validate(10, aiText({ intent: 'general_question', urgency: 'low', language: 'en', summary: 's', rep: 'A', qualification: 'qualified' })); return [!('rep' in r) && r.qualification === 'nurture', `rep field present: ${'rep' in r}, ${r.qualification}`]; });
t('U-30', 'Threshold: total 69', 'firmographic 29 + 40', 'review',
  () => { const r = validate(29, good('demo_request', 'high')); return [r.total_score === 69 && r.qualification === 'review', `${r.total_score}, ${r.qualification}`]; });
t('U-31', 'Threshold: total 70', 'firmographic 30 + 40', 'qualified',
  () => { const r = validate(30, good('demo_request', 'high')); return [r.total_score === 70 && r.qualification === 'qualified', `${r.total_score}, ${r.qualification}`]; });
t('U-32', 'Threshold: total 39', 'firmographic 9 + 30', 'nurture',
  () => { const r = validate(9, good('demo_request', 'low')); return [r.total_score === 39 && r.qualification === 'nurture', `${r.total_score}, ${r.qualification}`]; });
t('U-33', 'Threshold: total 40', 'firmographic 10 + 30', 'review',
  () => { const r = validate(10, good('demo_request', 'low')); return [r.total_score === 40 && r.qualification === 'review', `${r.total_score}, ${r.qualification}`]; });
t('U-34', 'Very long AI summary is capped', '1000 characters', 'summary max 300',
  () => { const r = validate(10, aiText({ intent: 'pricing', urgency: 'low', language: 'en', summary: 'x'.repeat(1000) })); return [r.ai_summary.length === 300, String(r.ai_summary.length)]; });

const results = [];
for (const test of tests) {
  let ok = false, actual = '';
  try { [ok, actual] = test.fn(); } catch (e) { actual = 'ERROR: ' + e.message; }
  results.push({ test_id: test.id, scenario: test.scenario, input: test.input, expected: test.expected, actual, status: ok ? 'PASS' : 'FAIL' });
  console.log(`${test.id}  ${ok ? 'PASS' : 'FAIL'}  ${test.scenario}  ->  ${actual}`);
}
const passed = results.filter((r) => r.status === 'PASS').length;
console.log(`\n${passed} of ${results.length} passed`);
fs.writeFileSync(path.join(__dirname, 'unit-results.json'), JSON.stringify(results, null, 2));
