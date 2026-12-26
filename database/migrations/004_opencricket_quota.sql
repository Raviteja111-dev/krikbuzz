create table if not exists cricket_api_monthly_quota (
  provider text not null,
  usage_month date not null,
  hits_used integer not null default 0 check (hits_used >= 0),
  hits_limit integer not null default 1000 check (hits_limit >= 1),
  exhausted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (provider, usage_month)
);
