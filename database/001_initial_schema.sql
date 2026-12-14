-- 001_initial_schema.sql : Lead Qualification and CRM Routing
begin;

create table sales_reps (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  email            text not null unique,
  territory        text not null check (territory in ('africa_europe','rest_of_world')),
  hubspot_owner_id text,
  slack_user_id    text,
  last_assigned_at timestamptz,
  is_active        boolean not null default true
);

create table leads (
  id                   uuid primary key default gen_random_uuid(),
  email                text not null unique check (email = lower(email)),
  first_name           text,
  last_name            text,
  phone_e164           text,
  country_code         char(2),
  company_name         text,
  company_domain       text,
  company_size         integer,
  intent               text,
  score                integer check (score between 0 and 100),
  qualification        text check (qualification in ('qualified','review','nurture','spam')),
  hubspot_contact_id   text,
  hubspot_company_id   text,
  hubspot_deal_id      text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- Every inbound request, saved before processing
create table lead_events (
  id          uuid primary key default gen_random_uuid(),
  event_id    text not null unique,          -- idempotency key
  source      text not null check (source in ('website','ads','email')),
  payload     jsonb not null,
  status      text not null default 'received'
              check (status in ('received','processing','completed','rejected','failed')),
  lead_id     uuid references leads(id) on delete set null,
  received_at timestamptz not null default now()
);

create table lead_locks (
  lock_key   text primary key,               -- normalized email
  event_id   text not null,
  expires_at timestamptz not null
);

create table enrichment_cache (
  domain     text primary key,
  data       jsonb not null,
  fetched_at timestamptz not null default now()
);

create table assignments (
  id           uuid primary key default gen_random_uuid(),
  lead_id      uuid not null references leads(id) on delete cascade,
  rep_id       uuid not null references sales_reps(id),
  assigned_at  timestamptz not null default now(),
  sla_due_at   timestamptz not null,
  responded_at timestamptz,
  escalated_at timestamptz
);
-- Only one open assignment per lead
create unique index one_open_assignment on assignments (lead_id) where responded_at is null;

create table execution_logs (
  id         bigint generated always as identity primary key,
  event_id   text not null,
  step       text not null,
  status     text not null check (status in ('ok','retry','error')),
  detail     jsonb,
  created_at timestamptz not null default now()
);

create table dead_letter_queue (
  id          uuid primary key default gen_random_uuid(),
  event_id    text not null references lead_events(event_id) on delete cascade,
  failed_step text not null,
  error       text not null,
  attempts    integer not null default 1,
  resolved_at timestamptz,
  created_at  timestamptz not null default now()
);

-- Block public API access; n8n connects directly to Postgres
alter table sales_reps        enable row level security;
alter table leads             enable row level security;
alter table lead_events       enable row level security;
alter table lead_locks        enable row level security;
alter table enrichment_cache  enable row level security;
alter table assignments       enable row level security;
alter table execution_logs    enable row level security;
alter table dead_letter_queue enable row level security;

commit;
