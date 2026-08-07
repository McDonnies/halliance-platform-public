create table if not exists interaction_collection_status (
  id bigserial primary key,
  log_id bigint not null unique,
  call boolean not null,
  communication boolean not null,
  email boolean not null,
  note boolean not null,
  task boolean not null,
  conversation boolean not null,
  errors jsonb,
  created_at timestamptz(6) not null default now(),
  updated_at timestamptz(6) not null default now(),
  constraint interaction_collection_status_log_id_fkey
    foreign key (log_id)
    references logs(id)
    on delete cascade
);
