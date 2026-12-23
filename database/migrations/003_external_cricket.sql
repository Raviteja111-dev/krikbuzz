-- External CricketData.org match storage and durable daily quota tracking.
-- Kept separate from simulated matches/balls/innings so the demo lifecycle is untouched.

create table if not exists external_matches (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'cricketdata' check (char_length(btrim(provider)) between 1 and 40),
  provider_match_id text not null check (char_length(btrim(provider_match_id)) between 1 and 120),
  data_source text not null default 'external' check (data_source = 'external'),
  name text not null,
  match_type text,
  status text not null default 'upcoming' check (status in ('live', 'upcoming', 'completed')),
  provider_status text not null default '',
  venue text,
  match_date text,
  start_time timestamptz,
  teams jsonb not null default '[]'::jsonb check (jsonb_typeof(teams) = 'array'),
  team_info jsonb not null default '[]'::jsonb check (jsonb_typeof(team_info) = 'array'),
  score jsonb not null default '[]'::jsonb check (jsonb_typeof(score) = 'array'),
  scorecard jsonb,
  commentary jsonb,
  commentary_available boolean not null default false,
  commentary_status text not null default 'not_synced'
    check (commentary_status in ('not_synced', 'synced', 'unavailable', 'error')),
  fantasy_enabled boolean not null default false,
  series_id text,
  provider_sync_status text not null default 'synced'
    check (provider_sync_status in ('synced', 'unavailable', 'error')),
  last_provider_sync_at timestamptz not null default now(),
  last_scorecard_sync_at timestamptz,
  last_commentary_sync_at timestamptz,
  last_error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists external_matches_provider_match_idx
  on external_matches (provider, provider_match_id);

create index if not exists external_matches_status_sync_idx
  on external_matches (status, last_provider_sync_at desc);

create table if not exists cricket_api_quota (
  provider text not null,
  usage_date date not null,
  hits_used integer not null default 0 check (hits_used >= 0),
  hits_limit integer not null default 100 check (hits_limit >= 1),
  exhausted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (provider, usage_date)
);

create table if not exists cricket_provider_state (
  provider text primary key,
  last_sync_at timestamptz,
  last_sync_status text,
  last_error_code text,
  updated_at timestamptz not null default now()
);
