-- Krikbuzz Live demo match seed (Phase 2)
-- Idempotent: safe to run repeatedly. Only creates the initial game/innings
-- when the demo match has none; it never resets live state or last_seq.

insert into matches (
  id,
  name,
  team1,
  team2,
  current_game_no,
  current_status,
  last_seq,
  team1_squad,
  team2_squad
)
values (
  'demo',
  'Demo Match — Mumbai Strikers vs Chennai Chargers',
  'Mumbai Strikers',
  'Chennai Chargers',
  1,
  'live',
  0,
  '[
    {"name": "Rohan Mehta", "role": "batter"},
    {"name": "Arjun Nair", "role": "batter"},
    {"name": "Vikram Singh", "role": "batter"},
    {"name": "Sameer Khan", "role": "batter"},
    {"name": "Dev Patel", "role": "all-rounder"},
    {"name": "Karan Joshi", "role": "wicketkeeper"},
    {"name": "Rahul Verma", "role": "all-rounder"},
    {"name": "Aditya Rao", "role": "bowler"},
    {"name": "Nikhil Sharma", "role": "bowler"},
    {"name": "Imran Qureshi", "role": "bowler"},
    {"name": "Yash Thakur", "role": "bowler"}
  ]'::jsonb,
  '[
    {"name": "Sanjay Iyer", "role": "batter"},
    {"name": "Prem Kumar", "role": "batter"},
    {"name": "Harish Reddy", "role": "batter"},
    {"name": "Ankit Bose", "role": "batter"},
    {"name": "Manoj Pillai", "role": "all-rounder"},
    {"name": "Dinesh Menon", "role": "wicketkeeper"},
    {"name": "Suresh Naidu", "role": "all-rounder"},
    {"name": "Ravi Deshmukh", "role": "bowler"},
    {"name": "Ashwin Kulkarni", "role": "bowler"},
    {"name": "Farhan Ali", "role": "bowler"},
    {"name": "Pranav Das", "role": "bowler"}
  ]'::jsonb
)
on conflict (id) do update
set
  name = excluded.name,
  team1 = excluded.team1,
  team2 = excluded.team2,
  team1_squad = coalesce(matches.team1_squad, excluded.team1_squad),
  team2_squad = coalesce(matches.team2_squad, excluded.team2_squad),
  updated_at = now();

insert into match_games (match_id, game_no, status)
select 'demo', 1, 'in_progress'
where not exists (select 1 from match_games where match_id = 'demo');

insert into innings (match_id, game_no, innings_number, batting_team, bowling_team)
select 'demo', 1, 1, 'Mumbai Strikers', 'Chennai Chargers'
where not exists (select 1 from innings where match_id = 'demo');
