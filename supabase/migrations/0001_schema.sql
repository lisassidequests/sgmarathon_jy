-- Jiayou Ledger schema. Money is integer cents (SGD). No payment details are stored anywhere.
create extension if not exists pgcrypto with schema extensions;

create table public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  join_code text not null unique,
  flag_off_at timestamptz not null,
  pledges_locked_at timestamptz,
  pen_start_times jsonb not null default '{}'::jsonb,
  charity_name text not null default 'MDDI for Good',
  charity_url text,
  charity_collection text not null default 'self' check (charity_collection in ('self', 'organiser')),
  pledge_cap_cents int not null default 500 check (pledge_cap_cents > 0 and pledge_cap_cents % 50 = 0),
  status text not null default 'open' check (status in ('setup', 'open', 'locked', 'live', 'finalised')),
  finalised_at timestamptz,
  created_at timestamptz not null default now()
);

-- Secrets live in tables with RLS on and no policies: unreadable from the client.
create table public.event_secrets (
  event_id uuid primary key references public.events on delete cascade,
  admin_passphrase_hash text not null
);

create table public.admin_tokens (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  label text not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table public.runners (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  name text not null,
  kind text not null check (kind in ('cutoff', 'time')),
  pb_seconds int,
  half_seconds int,
  start_pen text not null default 'F',
  expected_start_at timestamptz, -- override; else events.pen_start_times[start_pen]; else flag_off_at
  readiness_at_lock jsonb,
  unreleased_destination text not null default 'charity' check (unreleased_destination in ('charity', 'refund')),
  self_stake_amount int not null default 0 check (self_stake_amount >= 0 and self_stake_amount % 50 = 0),
  consent_at timestamptz,
  bib text,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table public.checkpoints (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  seq int not null,
  name text not null,
  km numeric(6, 3) not null,
  nominal_cutoff time,
  is_finish boolean not null default false,
  unique (event_id, seq)
);

create table public.time_gates (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  runner_id uuid not null references public.runners on delete cascade,
  seq int not null,
  label text not null,
  target_seconds int, -- null for the Finish gate
  is_finish_gate boolean not null default false,
  is_pb_gate boolean not null default false,
  check (is_finish_gate or target_seconds is not null)
);

create table public.participants (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 40),
  auth_user_id uuid references auth.users on delete set null,
  is_admin boolean not null default false,
  runner_id uuid unique references public.runners on delete set null,
  created_at timestamptz not null default now(),
  unique (event_id, auth_user_id)
);
create unique index participants_name_uniq on public.participants (event_id, lower(trim(display_name)));

create table public.participant_secrets (
  participant_id uuid primary key references public.participants on delete cascade,
  pin_hash text not null,
  failed_attempts int not null default 0,
  locked_until timestamptz
);

create table public.pledges (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  runner_id uuid not null references public.runners on delete cascade,
  participant_id uuid not null references public.participants on delete cascade,
  kind text not null check (kind in ('milestone', 'time_gate', 'jiayou')),
  amount int not null check (amount >= 50 and amount % 50 = 0),
  checkpoint_id uuid references public.checkpoints on delete restrict,
  time_gate_id uuid references public.time_gates on delete restrict,
  message text check (char_length(message) <= 280),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'milestone') = (checkpoint_id is not null)),
  check ((kind = 'time_gate') = (time_gate_id is not null))
);
create index on public.pledges (participant_id, runner_id);
create index on public.pledges (event_id);

create table public.predictions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  runner_id uuid not null references public.runners on delete cascade,
  participant_id uuid not null references public.participants on delete cascade,
  checkpoint_id uuid references public.checkpoints on delete cascade, -- Jasmine: last CP cleared (finish CP = finished)
  finish_seconds int check (finish_seconds > 0),
  updated_at timestamptz not null default now(),
  unique (runner_id, participant_id)
);

create table public.results (
  runner_id uuid primary key references public.runners on delete cascade,
  event_id uuid not null references public.events on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'running', 'finished', 'cut', 'dns', 'medical', 'cancelled')),
  last_cleared_seq int not null default 0,
  finish_seconds int,
  updated_by text,
  updated_at timestamptz not null default now()
);

create table public.splits (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  runner_id uuid not null references public.runners on delete cascade,
  label text not null,
  km numeric(6, 3),
  elapsed_seconds int,
  source text not null default 'manual' check (source in ('manual', 'tracking')),
  recorded_at timestamptz not null default now()
);

create table public.cheers (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  runner_id uuid references public.runners on delete cascade,
  participant_id uuid not null references public.participants on delete cascade,
  message text not null check (char_length(message) between 1 and 280),
  training_log_id uuid,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.training_logs (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  runner_id uuid not null references public.runners on delete cascade,
  posted_by_participant_id uuid references public.participants on delete set null,
  source text not null check (source in ('screenshot', 'manual')),
  run_date date not null,
  start_time time,
  activity text check (activity in ('easy', 'long', 'tempo', 'intervals', 'walk', 'other')),
  distance_km numeric(6, 2) not null check (distance_km > 0 and distance_km < 200),
  duration_seconds int not null check (duration_seconds > 0),
  avg_pace_s int,
  avg_hr int,
  cadence int,
  elev_m int,
  kcal int,
  splits jsonb,
  effort smallint check (effort between 1 and 5),
  feeling text,
  notes text check (char_length(notes) <= 1000),
  image_paths text[] not null default '{}', -- storage paths; empty when "stats only"
  ai_extracted jsonb,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.training_logs (runner_id, run_date);

create table public.admin_actions (
  id bigint generated always as identity primary key,
  event_id uuid references public.events on delete cascade,
  actor text not null,
  action text not null,
  payload jsonb,
  created_at timestamptz not null default now()
);
