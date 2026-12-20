// n8n Code node (Run Once for All Items): deterministic firmographic score, max 60.
// The remaining 40 points come from AI intent in a later step.
const lead = $('Normalize Lead').first().json;
const company = $input.first().json || {};

// Core markets: Africa and Europe territory (adjust to client rules)
const CORE_MARKETS = ['NG', 'GH', 'KE', 'ZA', 'EG', 'GB', 'DE', 'FR'];

// "1k-5k", "11-50", "10k+" -> midpoint number, or null
function parseRange(text) {
  if (typeof text !== 'string') return null;
  const nums = text.toLowerCase().replace(/\+/g, '').split('-').map((part) => {
    const m = part.trim().match(/^(\d+(?:\.\d+)?)(k)?$/);
    return m ? parseFloat(m[1]) * (m[2] ? 1000 : 1) : null;
  });
  if (nums.some((n) => n === null)) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

const about = company.about || {};
const exact = Number(about.totalEmployeesExact);
const employees = exact > 0 ? exact : parseRange(about.totalEmployees);

// Company size: 30 points maximum
let sizePoints = 0;
if (employees !== null && employees !== undefined) {
  if (employees >= 10 && employees <= 500) sizePoints = 30;
  else if (employees > 500 && employees <= 5000) sizePoints = 20;
  else if (employees > 5000) sizePoints = 15;
  else sizePoints = 10;
}

// Country: 20 points maximum (lead's country first, then company HQ)
const hq = company.locations?.headquarters?.country?.code;
const country = lead.country_code || (hq ? hq.toUpperCase() : null);
let countryPoints = 0;
if (country) countryPoints = CORE_MARKETS.includes(country) ? 20 : 10;

// Business email: 10 points
const emailPoints = lead.is_free_email ? 0 : 10;

const enrichmentOk = employees !== null && employees !== undefined;

return [{
  json: {
    ...lead,
    country_code: country,
    employees,
    enrichment_status: enrichmentOk ? 'ok' : 'missing',
    score_size: sizePoints,
    score_country: countryPoints,
    score_email: emailPoints,
    firmographic_score: sizePoints + countryPoints + emailPoints,
  },
}];
