-- Extended features: follow/notifications, tournament series names, preferences.
-- Kept additive so existing simulated/external match storage stays untouched.

alter table external_matches add column if not exists series_name text;

create table if not exists match_follows (
  user_id uuid not null references profiles(id) on delete cascade,
  match_id text not null check (char_length(btrim(match_id)) between 1 and 128),
  source text not null default 'simulated' check (source in ('simulated', 'external')),
  created_at timestamptz not null default now(),
  primary key (user_id, match_id)
);

create index if not exists match_follows_match_idx
  on match_follows (match_id);

create table if not exists notification_preferences (
  user_id uuid primary key references profiles(id) on delete cascade,
  wickets boolean not null default true,
  boundaries boolean not null default true,
  innings_end boolean not null default true,
  match_start boolean not null default true,
  result boolean not null default true,
  browser_alerts boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists match_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  match_id text not null,
  source text not null default 'simulated' check (source in ('simulated', 'external')),
  event_type text not null check (event_type in ('wicket', 'boundary', 'innings_end', 'match_start', 'result')),
  event_key text not null,
  title text not null,
  body text not null default '',
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  read_at timestamptz,
  unique (user_id, match_id, event_key)
);

create index if not exists match_notifications_user_created_idx
  on match_notifications (user_id, created_at desc);

create index if not exists match_notifications_pending_idx
  on match_notifications (user_id, delivered_at)
  where delivered_at is null;

create table if not exists intelligence_conversations (
  id uuid primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  match_id text,
  entities jsonb not null default '{}'::jsonb,
  turns jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists intelligence_conversations_user_updated_idx
  on intelligence_conversations (user_id, updated_at desc);
