// n8n Code node (Run Once for All Items): validate the AI answer, then qualify.
// Rules decide the score. The AI only supplies intent and urgency labels.
const lead = $('Firmographic Score').first().json;
const response = $input.first().json || {};

const INTENTS = ['demo_request', 'pricing', 'general_question', 'support', 'spam', 'unknown'];
const URGENCIES = ['high', 'medium', 'low'];

// Returns a clean object, or null when the AI answer is unusable
function readAiAnswer(res) {
  try {
    const text = res.candidates[0].content.parts[0].text;
    const data = JSON.parse(text);
    if (!INTENTS.includes(data.intent)) return null;
    if (!URGENCIES.includes(data.urgency)) return null;
    if (typeof data.language !== 'string' || typeof data.summary !== 'string') return null;
    return {
      intent: data.intent,
      urgency: data.urgency,
      language: data.language.slice(0, 10),
      summary: data.summary.slice(0, 300),
    };
  } catch (e) {
    return null;
  }
}

const ai = readAiAnswer(response);
const aiOk = ai !== null;
const result = aiOk ? ai : { intent: 'unknown', urgency: 'low', language: null, summary: null };

// Intent points: maximum 40
const BASE = { demo_request: 30, pricing: 25, general_question: 10, support: 5, spam: 0, unknown: 0 };
const BONUS = { high: 10, medium: 5, low: 0 };
const intentPoints = Math.min(40, BASE[result.intent] + BONUS[result.urgency]);

const total = lead.firmographic_score + intentPoints;

let qualification;
if (result.intent === 'spam') qualification = 'spam';
else if (!aiOk) qualification = 'review';          // AI failed: a human decides
else if (total >= 70) qualification = 'qualified';
else if (total >= 40) qualification = 'review';
else qualification = 'nurture';

return [{
  json: {
    ...lead,
    intent: result.intent,
    urgency: result.urgency,
    language: result.language,
    ai_summary: result.summary,
    ai_status: aiOk ? 'ok' : 'failed',
    score_intent: intentPoints,
    total_score: total,
    qualification,
  },
}];
