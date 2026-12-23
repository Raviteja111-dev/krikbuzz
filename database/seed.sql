-- Krikbuzz Live match seed (Phase 1 multi-match demo data)
-- Idempotent: safe to run repeatedly. Only creates the initial game/innings
-- for the demo match when it has none; it never resets live state or last_seq.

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
values
(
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
),
(
  'live-2',
  'Bengaluru Blazers vs Delhi Dynamos',
  'Bengaluru Blazers',
  'Delhi Dynamos',
  1,
  'live',
  0,
  '[
    {"name": "Aarav Shetty", "role": "batter"},
    {"name": "Kunal Rao", "role": "batter"},
    {"name": "Tejas Kamath", "role": "batter"},
    {"name": "Manav Hegde", "role": "batter"},
    {"name": "Ritwik Bhat", "role": "all-rounder"},
    {"name": "Siddharth Pai", "role": "wicketkeeper"},
    {"name": "Dhruv Shenoy", "role": "all-rounder"},
    {"name": "Vivek Nayak", "role": "bowler"},
    {"name": "Abhinav Shetty", "role": "bowler"},
    {"name": "Karthik Achar", "role": "bowler"},
    {"name": "Gaurav Rai", "role": "bowler"}
  ]'::jsonb,
  '[
    {"name": "Ishaan Kapoor", "role": "batter"},
    {"name": "Rudra Malhotra", "role": "batter"},
    {"name": "Kabir Chopra", "role": "batter"},
    {"name": "Aryan Khanna", "role": "batter"},
    {"name": "Devansh Sethi", "role": "all-rounder"},
    {"name": "Nakul Bhardwaj", "role": "wicketkeeper"},
    {"name": "Yuvan Kohli", "role": "all-rounder"},
    {"name": "Pranay Arora", "role": "bowler"},
    {"name": "Shaurya Bedi", "role": "bowler"},
    {"name": "Nishant Tandon", "role": "bowler"},
    {"name": "Reyansh Bhatia", "role": "bowler"}
  ]'::jsonb
),
(
  'upcoming-1',
  'Punjab Panthers vs Hyderabad Hawks',
  'Punjab Panthers',
  'Hyderabad Hawks',
  1,
  'upcoming',
  0,
  '[
    {"name": "Gurpreet Gill", "role": "batter"},
    {"name": "Harjot Sandhu", "role": "batter"},
    {"name": "Manvir Grewal", "role": "batter"},
    {"name": "Jaskaran Bains", "role": "batter"},
    {"name": "Armaan Dhillon", "role": "all-rounder"},
    {"name": "Navjot Sekhon", "role": "wicketkeeper"},
    {"name": "Ekam Randhawa", "role": "all-rounder"},
    {"name": "Sukhdeep Brar", "role": "bowler"},
    {"name": "Ranjot Sidhu", "role": "bowler"},
    {"name": "Tejinder Virk", "role": "bowler"},
    {"name": "Prabhjot Aulakh", "role": "bowler"}
  ]'::jsonb,
  '[
    {"name": "Faisal Ahmed", "role": "batter"},
    {"name": "Imtiaz Khan", "role": "batter"},
    {"name": "Zaid Qureshi", "role": "batter"},
    {"name": "Salman Baig", "role": "batter"},
    {"name": "Ayaan Siddiqui", "role": "all-rounder"},
    {"name": "Rizwan Mirza", "role": "wicketkeeper"},
    {"name": "Faraz Ansari", "role": "all-rounder"},
    {"name": "Nadeem Ashraf", "role": "bowler"},
    {"name": "Sohail Raza", "role": "bowler"},
    {"name": "Arif Iqbal", "role": "bowler"},
    {"name": "Waseem Zaidi", "role": "bowler"}
  ]'::jsonb
),
(
  'completed-1',
  'Kolkata Kings vs Rajasthan Rangers',
  'Kolkata Kings',
  'Rajasthan Rangers',
  1,
  'completed',
  0,
  '[
    {"name": "Sourav Chatterjee", "role": "batter"},
    {"name": "Anirban Ghosh", "role": "batter"},
    {"name": "Debashish Roy", "role": "batter"},
    {"name": "Ritam Sen", "role": "batter"},
    {"name": "Arindam Dutta", "role": "all-rounder"},
    {"name": "Tanmoy Saha", "role": "wicketkeeper"},
    {"name": "Sayan Mukherjee", "role": "all-rounder"},
    {"name": "Bikash Mondal", "role": "bowler"},
    {"name": "Arijit Basu", "role": "bowler"},
    {"name": "Prasenjit Das", "role": "bowler"},
    {"name": "Rajat Banerjee", "role": "bowler"}
  ]'::jsonb,
  '[
    {"name": "Vikram Rathore", "role": "batter"},
    {"name": "Mahendra Shekhawat", "role": "batter"},
    {"name": "Jaydev Chauhan", "role": "batter"},
    {"name": "Raghav Solanki", "role": "batter"},
    {"name": "Bhanu Pratap", "role": "all-rounder"},
    {"name": "Kishore Meena", "role": "wicketkeeper"},
    {"name": "Dinesh Bishnoi", "role": "all-rounder"},
    {"name": "Om Prakash", "role": "bowler"},
    {"name": "Shyam Lal", "role": "bowler"},
    {"name": "Ramesh Purohit", "role": "bowler"},
    {"name": "Gopal Vyas", "role": "bowler"}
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
