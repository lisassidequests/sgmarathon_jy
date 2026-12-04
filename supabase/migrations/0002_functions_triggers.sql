-- Helper functions (SECURITY DEFINER so RLS policies can call them without recursion).
create or replace function public.my_participant_id(p_event uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from participants where event_id = p_event and auth_user_id = auth.uid() and auth.uid() is not null
$$;

create or replace function public.is_member(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from participants where event_id = p_event and auth_user_id = auth.uid() and auth.uid() is not null)
$$;

create or replace function public.is_event_admin(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from participants where event_id = p_event and auth_user_id = auth.uid() and auth.uid() is not null and is_admin)
$$;

create or replace function public.is_runner_self(p_runner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from participants where runner_id = p_runner and auth_user_id = auth.uid() and auth.uid() is not null)
$$;

-- The single source of truth for the pledge window. Auto-locks at flag-off without any cron job.
create or replace function public.pledges_open(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from events
    where id = p_event and status = 'open' and pledges_locked_at is null and now() < flag_off_at
  )
$$;

-- Pledge rules, enforced in the database (§3.5, acceptance #2, #4, #6).
create or replace function public.trg_pledges_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r runners%rowtype;
  ev events%rowtype;
  others int;
begin
  if tg_op = 'DELETE' then
    if old.kind <> 'jiayou' and not pledges_open(old.event_id) then
      raise exception 'Pledges are locked' using errcode = 'P0001';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and (new.participant_id <> old.participant_id or new.runner_id <> old.runner_id or new.event_id <> old.event_id) then
    raise exception 'Cannot move a pledge to another person or runner' using errcode = 'P0001';
  end if;

  -- Ownership first (RLS WITH CHECK runs after BEFORE triggers; don't leak others' totals).
  if auth.uid() is not null and new.participant_id is distinct from my_participant_id(new.event_id) then
    raise exception 'You can only pledge as yourself' using errcode = '42501';
  end if;

  -- Serialise concurrent pledges by the same person so the cap cannot be raced.
  perform 1 from participants where id = new.participant_id for update;

  select * into r from runners where id = new.runner_id;
  select * into ev from events where id = new.event_id;
  if r.event_id is distinct from new.event_id then
    raise exception 'Runner is not in this event' using errcode = 'P0001';
  end if;
  if not exists (select 1 from participants where id = new.participant_id and event_id = new.event_id) then
    raise exception 'Participant is not in this event' using errcode = 'P0001';
  end if;

  if new.kind = 'jiayou' then
    if ev.status = 'finalised' then
      raise exception 'Event is finalised' using errcode = 'P0001';
    end if;
  else
    if not pledges_open(new.event_id) then
      raise exception 'Pledges are locked' using errcode = 'P0001';
    end if;
  end if;

  if r.consent_at is null then
    raise exception '% has not confirmed consent yet', r.name using errcode = 'P0001';
  end if;

  if new.kind = 'milestone' then
    if r.kind <> 'cutoff' then raise exception 'Checkpoint pledges are only for cut-off runners' using errcode = 'P0001'; end if;
    if not exists (select 1 from checkpoints where id = new.checkpoint_id and event_id = new.event_id) then
      raise exception 'Unknown checkpoint' using errcode = 'P0001';
    end if;
  elsif new.kind = 'time_gate' then
    if r.kind <> 'time' then raise exception 'Time-gate pledges are only for time runners' using errcode = 'P0001'; end if;
    if not exists (select 1 from time_gates where id = new.time_gate_id and runner_id = new.runner_id) then
      raise exception 'Unknown time gate' using errcode = 'P0001';
    end if;
  end if;

  select coalesce(sum(amount), 0) into others
  from pledges where participant_id = new.participant_id and runner_id = new.runner_id and id <> new.id;
  if others + new.amount > ev.pledge_cap_cents then
    raise exception 'Over the cap: max $% per person per runner ($% left)',
      to_char(ev.pledge_cap_cents / 100.0, 'FM990.00'), to_char((ev.pledge_cap_cents - others) / 100.0, 'FM990.00')
      using errcode = 'P0001';
  end if;

  new.updated_at := now();
  return new;
end $$;

create trigger pledges_guard before insert or update or delete on public.pledges
for each row execute function public.trg_pledges_guard();

-- Predictions: same window as pledges.
create or replace function public.trg_predictions_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not pledges_open(coalesce(new.event_id, old.event_id)) then
    raise exception 'Predictions are locked' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger predictions_guard before insert or update or delete on public.predictions
for each row execute function public.trg_predictions_guard();

-- Time gates: frozen once pledges lock.
create or replace function public.trg_time_gates_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not pledges_open(coalesce(new.event_id, old.event_id)) then
    raise exception 'The ladder is locked' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger time_gates_guard before insert or update or delete on public.time_gates
for each row execute function public.trg_time_gates_guard();

-- Runner settings that affect money (self-stake, destination, kind) freeze at lock; consent cannot be withdrawn once pledged.
create or replace function public.trg_runners_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.self_stake_amount, new.unreleased_destination, new.kind)
     is distinct from (old.self_stake_amount, old.unreleased_destination, old.kind)
     and not pledges_open(new.event_id) then
    raise exception 'Runner settings are locked' using errcode = 'P0001';
  end if;
  if old.consent_at is not null and new.consent_at is null
     and exists (select 1 from pledges where runner_id = new.id) then
    raise exception 'Consent cannot be withdrawn once pledges exist' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger runners_guard before update on public.runners
for each row execute function public.trg_runners_guard();

-- Training logs: keep updated_at fresh.
create or replace function public.trg_touch_updated_at() returns trigger
language plpgsql set search_path = public as $$ begin new.updated_at := now(); return new; end $$;
create trigger training_logs_touch before update on public.training_logs
for each row execute function public.trg_touch_updated_at();

-- Every runner has a results row.
create or replace function public.trg_runner_result() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into results (runner_id, event_id) values (new.id, new.event_id) on conflict do nothing;
  return new;
end $$;
create trigger runners_result after insert on public.runners
for each row execute function public.trg_runner_result();
