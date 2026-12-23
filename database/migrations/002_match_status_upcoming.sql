alter table matches drop constraint if exists matches_current_status_check;

alter table matches
  add constraint matches_current_status_check
  check (current_status in ('live', 'upcoming', 'completed'));
