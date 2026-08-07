create table if not exists logs (
  id bigserial primary key,
  deal_id text,
  summary jsonb,
  request_context text not null default 'deal',
  errors text[] not null default '{}',
  prompt_char_count integer not null default 0,
  token_count integer not null default 0,
  request_cost_usd numeric(12, 8) not null default 0,
  created_at timestamptz(6) not null default now()
);

create table if not exists deal_summaries (
  id bigserial primary key,
  deal_id text not null unique,
  summary jsonb,
  created_at timestamptz(6) not null default now(),
  updated_at timestamptz(6) not null default now(),
  needs_update boolean not null default true,
  last_summary_generated_at timestamptz(6) not null default now(),
  last_auto_requested_at timestamptz(6)
);

create table if not exists interaction_summaries (
  id bigserial primary key,
  deal_id text,
  source_type text not null,
  source_id text not null,
  summary text not null,
  created_at timestamptz(6) not null default now(),
  updated_at timestamptz(6) not null default now()
);
