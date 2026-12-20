// n8n Code node (Run Once for All Items): validate and normalize a lead
const body = $('Webhook').first().json.body;

const clean = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

// name -> [ISO code, dialling code]
const COUNTRIES = {
  'nigeria': ['NG', '234'], 'ghana': ['GH', '233'], 'kenya': ['KE', '254'],
  'south africa': ['ZA', '27'], 'egypt': ['EG', '20'],
  'united kingdom': ['GB', '44'], 'uk': ['GB', '44'],
  'germany': ['DE', '49'], 'france': ['FR', '33'],
  'united states': ['US', '1'], 'usa': ['US', '1'], 'canada': ['CA', '1'],
  'india': ['IN', '91'], 'united arab emirates': ['AE', '971'], 'uae': ['AE', '971'],
};
const FREE_DOMAINS = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'icloud.com', 'proton.me'];

function findCountry(value) {
  const key = (clean(value) || '').toLowerCase();
  if (COUNTRIES[key]) return COUNTRIES[key];
  return Object.values(COUNTRIES).find(([iso]) => iso.toLowerCase() === key) || null;
}

// Returns E.164 format, or null when the number cannot be trusted
function toE164(value, dial) {
  const raw = clean(value);
  if (!raw) return null;
  let digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) {
    // already international
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (!dial) {
    return null;
  } else if (digits.startsWith('0')) {
    digits = dial + digits.slice(1);
  } else if (dial === '1' && digits.length === 10) {
    digits = dial + digits;
  } else if (!digits.startsWith(dial)) {
    return null;
  }
  return /^[1-9]\d{7,14}$/.test(digits) ? '+' + digits : null;
}

const email = (clean(body.email) || '').toLowerCase();
const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
const domain = emailValid ? email.split('@')[1] : null;
const isFree = FREE_DOMAINS.includes(domain);
const country = findCountry(body.country);

return [{
  json: {
    event_id: body.event_id,
    source: body.source,
    email,
    email_valid: emailValid,
    is_free_email: isFree,
    company_domain: isFree ? null : domain,
    first_name: clean(body.first_name),
    last_name: clean(body.last_name),
    company_name: clean(body.company_name),
    country_code: country ? country[0] : null,
    phone_e164: toE164(body.phone, country && country[1]),
    message: (clean(body.message) || '').slice(0, 2000),
  },
}];
