-- Krikbuzz Live initial schema (Phase 2)
-- Apply with: npm run db:migrate
-- profiles references Supabase auth.users(id); plain PostgreSQL test databases
-- must provide an auth.users stub table before applying this migration.

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  email text not null unique check (char_length(email) <= 254),
  role text not null default 'fan' check (role in ('fan', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists matches (
  id text primary key,
  name text not null,
  team1 text not null,
  team2 text not null,
  current_game_no integer not null default 1 check (current_game_no >= 1),
  current_status text not null default 'live' check (current_status in ('live', 'upcoming', 'completed')),
  last_seq integer not null default 0 check (last_seq >= 0),
  team1_squad jsonb,
  team2_squad jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists match_games (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references matches(id) on delete cascade,
  game_no integer not null check (game_no >= 1),
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (match_id, game_no)
);

create unique index if not exists match_games_one_in_progress_idx
  on match_games (match_id) where status = 'in_progress';

create table if not exists innings (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references matches(id) on delete cascade,
  game_no integer not null check (game_no >= 1),
  innings_number integer not null check (innings_number in (1, 2)),
  batting_team text not null,
  bowling_team text not null,
  runs integer not null default 0 check (runs >= 0),
  wickets integer not null default 0 check (wickets between 0 and 10),
  legal_balls integer not null default 0 check (legal_balls between 0 and 120),
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (match_id, game_no, innings_number)
);

create unique index if not exists innings_one_in_progress_idx
  on innings (match_id, game_no) where status = 'in_progress';

create table if not exists balls (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references matches(id) on delete cascade,
  game_no integer not null check (game_no >= 1),
  innings integer not null check (innings in (1, 2)),
  seq integer not null check (seq > 0),
  over_number integer not null check (over_number between 1 and 20),
  ball_number integer not null check (ball_number between 1 and 6),
  batter text not null,
  bowler text not null,
  batter_runs integer not null default 0 check (batter_runs >= 0),
  extra_type text check (extra_type in ('wide', 'no_ball', 'bye', 'leg_bye')),
  extra_runs integer not null default 0 check (extra_runs >= 0),
  total_runs integer not null check (total_runs >= 0 and total_runs = batter_runs + extra_runs),
  is_wicket boolean not null default false,
  wicket_type text,
  is_legal boolean not null default true,
  commentary text not null default '',
  commentary_source text not null default 'template' check (commentary_source in ('template', 'gemini')),
  created_at timestamptz not null default now(),
  unique (match_id, seq)
);

create index if not exists balls_match_innings_over_idx
  on balls (match_id, game_no, innings, over_number);

create table if not exists predictions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  match_id text not null references matches(id) on delete cascade,
  game_no integer not null check (game_no >= 1),
  innings integer not null check (innings in (1, 2)),
  over integer not null check (over between 1 and 20),
  bucket text not null check (bucket in ('0-5', '6-10', '11+')),
  points integer check (points in (0, 3, 10)),
  actual_runs integer check (actual_runs >= 0),
  status text not null default 'pending' check (status in ('pending', 'scored', 'void')),
  created_at timestamptz not null default now(),
  scored_at timestamptz,
  unique (user_id, match_id, game_no, innings, over)
);

create index if not exists predictions_settlement_idx
  on predictions (match_id, game_no, innings, over, status);

create table if not exists chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  match_id text not null references matches(id) on delete cascade,
  text text not null check (char_length(text) between 1 and 500),
  moderation_status text not null default 'approved' check (moderation_status = 'approved'),
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_match_created_idx
  on chat_messages (match_id, created_at desc);

create table if not exists innings_summaries (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references matches(id) on delete cascade,
  game_no integer not null check (game_no >= 1),
  innings integer not null check (innings in (1, 2)),
  summary text not null,
  highlights jsonb not null check (
    jsonb_typeof(highlights) = 'array' and jsonb_array_length(highlights) = 3
  ),
  generation_source text not null check (generation_source in ('gemini', 'template')),
  created_at timestamptz not null default now(),
  unique (match_id, game_no, innings)
);
