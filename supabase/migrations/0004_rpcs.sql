-- ===== Identity =====

create or replace function public.join_event(p_code text, p_name text, p_pin text)
returns public.participants
language plpgsql security definer set search_path = public, extensions as $$
declare
  ev events%rowtype;
  p participants%rowtype;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = 'P0001'; end if;
  if p_pin !~ '^\d{4}$' then raise exception 'PIN must be 4 digits' using errcode = 'P0001'; end if;
  if char_length(trim(p_name)) not between 1 and 40 then raise exception 'Name must be 1–40 characters' using errcode = 'P0001'; end if;
  select * into ev from events where upper(join_code) = upper(trim(p_code));
  if not found then raise exception 'Unknown event code' using errcode = 'P0001'; end if;

  select * into p from participants where event_id = ev.id and auth_user_id = auth.uid();
  if found then return p; end if;

  if exists (select 1 from participants where event_id = ev.id and lower(trim(display_name)) = lower(trim(p_name))) then
    raise exception 'That name is taken. If it is you, use "I''ve joined before" with your PIN.' using errcode = 'P0001';
  end if;

  insert into participants (event_id, display_name, auth_user_id) values (ev.id, trim(p_name), auth.uid()) returning * into p;
  insert into participant_secrets (participant_id, pin_hash) values (p.id, crypt(p_pin, gen_salt('bf')));
  return p;
end $$;

create or replace function public.recover_identity(p_code text, p_name text, p_pin text)
returns public.participants
language plpgsql security definer set search_path = public, extensions as $$
declare
  ev events%rowtype;
  p participants%rowtype;
  s participant_secrets%rowtype;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = 'P0001'; end if;
  select * into ev from events where upper(join_code) = upper(trim(p_code));
  if not found then raise exception 'Unknown event code' using errcode = 'P0001'; end if;
  select * into p from participants where event_id = ev.id and lower(trim(display_name)) = lower(trim(p_name));
  if not found then raise exception 'No one with that name has joined' using errcode = 'P0001'; end if;
  select * into s from participant_secrets where participant_id = p.id for update;
  if s.locked_until is not null and s.locked_until > now() then
    raise exception 'Too many wrong PINs. Try again in 15 minutes.' using errcode = 'P0001';
  end if;
  if s.pin_hash <> crypt(p_pin, s.pin_hash) then
    update participant_secrets set failed_attempts = failed_attempts + 1,
      locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else null end
    where participant_id = p.id;
    raise exception 'Wrong PIN' using errcode = 'P0001';
  end if;
  update participant_secrets set failed_attempts = 0, locked_until = null where participant_id = p.id;
  -- Free this device from any other identity it had in the event, then bind.
  update participants set auth_user_id = null where event_id = ev.id and auth_user_id = auth.uid() and id <> p.id;
  update participants set auth_user_id = auth.uid() where id = p.id returning * into p;
  return p;
end $$;

create or replace function public.claim_admin(p_event uuid, p_passphrase text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare h text; pid uuid;
begin
  pid := my_participant_id(p_event);
  if pid is null then raise exception 'Join the event first' using errcode = 'P0001'; end if;
  select admin_passphrase_hash into h from event_secrets where event_id = p_event;
  if h is null or h <> crypt(p_passphrase, h) then
    perform pg_sleep(1);
    raise exception 'Wrong passphrase' using errcode = 'P0001';
  end if;
  update participants set is_admin = true where id = pid;
  insert into admin_actions (event_id, actor, action) values (p_event, 'participant:' || pid, 'claim_admin');
  return true;
end $$;

-- ===== Admin auth: either an admin session or an admin API token (for the race-day agent) =====

create or replace function public.assert_admin(p_event uuid, p_admin_token text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare label text;
begin
  if is_event_admin(p_event) then
    return 'participant:' || my_participant_id(p_event);
  end if;
  if p_admin_token is not null then
    select t.label into label from admin_tokens t
    where t.event_id = p_event and t.revoked_at is null and t.token_hash = encode(digest(p_admin_token, 'sha256'), 'hex');
    if found then return 'token:' || label; end if;
  end if;
  raise exception 'Admin only' using errcode = '42501';
end $$;

create or replace function public.log_admin(p_event uuid, p_actor text, p_action text, p_payload jsonb) returns void
language sql security definer set search_path = public as $$
  insert into admin_actions (event_id, actor, action, payload) values (p_event, p_actor, p_action, p_payload)
$$;

create or replace function public.admin_create_token(p_event uuid, p_label text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare actor text; tok text;
begin
  if not is_event_admin(p_event) then raise exception 'Admin only' using errcode = '42501'; end if;
  actor := 'participant:' || my_participant_id(p_event);
  tok := 'jy_' || encode(gen_random_bytes(24), 'hex');
  insert into admin_tokens (event_id, label, token_hash) values (p_event, p_label, encode(digest(tok, 'sha256'), 'hex'));
  perform log_admin(p_event, actor, 'create_token', jsonb_build_object('label', p_label));
  return tok;
end $$;

create or replace function public.admin_revoke_tokens(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_event_admin(p_event) then raise exception 'Admin only' using errcode = '42501'; end if;
  update admin_tokens set revoked_at = now() where event_id = p_event and revoked_at is null;
  perform log_admin(p_event, 'participant:' || my_participant_id(p_event), 'revoke_tokens', null);
end $$;

create or replace function public.admin_set_passphrase(p_event uuid, p_new text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_event_admin(p_event) then raise exception 'Admin only' using errcode = '42501'; end if;
  if char_length(p_new) < 8 then raise exception 'Use at least 8 characters' using errcode = 'P0001'; end if;
  update event_secrets set admin_passphrase_hash = crypt(p_new, gen_salt('bf')) where event_id = p_event;
  perform log_admin(p_event, 'participant:' || my_participant_id(p_event), 'set_passphrase', null);
end $$;

-- ===== Results console (all logged; callable with an admin token) =====

create or replace function public.runner_event(p_runner uuid) returns uuid
language sql stable security definer set search_path = public as $$ select event_id from runners where id = p_runner $$;

create or replace function public.assert_not_finalised(p_event uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if exists (select 1 from events where id = p_event and status = 'finalised') then
    raise exception 'Event is finalised; unfinalise first' using errcode = 'P0001';
  end if;
end $$;

create or replace function public.admin_mark_cleared(p_runner uuid, p_seq int, p_admin_token text default null)
returns public.results
language plpgsql security definer set search_path = public as $$
declare ev uuid := runner_event(p_runner); actor text; r results%rowtype;
begin
  actor := assert_admin(ev, p_admin_token);
  perform assert_not_finalised(ev);
  update results set last_cleared_seq = greatest(last_cleared_seq, p_seq),
    status = case when status = 'pending' then 'running' else status end,
    updated_by = actor, updated_at = now()
  where runner_id = p_runner returning * into r;
  perform log_admin(ev, actor, 'mark_cleared', jsonb_build_object('runner_id', p_runner, 'seq', p_seq));
  return r;
end $$;

create or replace function public.admin_set_last_cleared(p_runner uuid, p_seq int, p_admin_token text default null)
returns public.results
language plpgsql security definer set search_path = public as $$
declare ev uuid := runner_event(p_runner); actor text; r results%rowtype;
begin
  actor := assert_admin(ev, p_admin_token);
  perform assert_not_finalised(ev);
  update results set last_cleared_seq = greatest(p_seq, 0), updated_by = actor, updated_at = now()
  where runner_id = p_runner returning * into r;
  perform log_admin(ev, actor, 'set_last_cleared', jsonb_build_object('runner_id', p_runner, 'seq', p_seq));
  return r;
end $$;

create or replace function public.admin_set_finish(p_runner uuid, p_finish_seconds int, p_admin_token text default null)
returns public.results
language plpgsql security definer set search_path = public as $$
declare ev uuid := runner_event(p_runner); actor text; r results%rowtype; maxseq int;
begin
  actor := assert_admin(ev, p_admin_token);
  perform assert_not_finalised(ev);
  if p_finish_seconds is null or p_finish_seconds <= 0 then raise exception 'Finish time required' using errcode = 'P0001'; end if;
  select coalesce(max(seq), 0) into maxseq from checkpoints where event_id = ev;
  update results set status = 'finished', finish_seconds = p_finish_seconds, last_cleared_seq = maxseq,
    updated_by = actor, updated_at = now()
  where runner_id = p_runner returning * into r;
  perform log_admin(ev, actor, 'set_finish', jsonb_build_object('runner_id', p_runner, 'finish_seconds', p_finish_seconds));
  return r;
end $$;

create or replace function public.admin_set_status(p_runner uuid, p_status text, p_last_cleared_seq int default null, p_admin_token text default null)
returns public.results
language plpgsql security definer set search_path = public as $$
declare ev uuid := runner_event(p_runner); actor text; r results%rowtype;
begin
  actor := assert_admin(ev, p_admin_token);
  perform assert_not_finalised(ev);
  if p_status not in ('pending', 'running', 'finished', 'cut', 'dns', 'medical', 'cancelled') then
    raise exception 'Bad status' using errcode = 'P0001';
  end if;
  update results set status = p_status,
    last_cleared_seq = case when p_status = 'dns' then 0 else coalesce(p_last_cleared_seq, last_cleared_seq) end,
    finish_seconds = case when p_status = 'finished' then finish_seconds else null end,
    updated_by = actor, updated_at = now()
  where runner_id = p_runner returning * into r;
  perform log_admin(ev, actor, 'set_status', jsonb_build_object('runner_id', p_runner, 'status', p_status, 'last_cleared_seq', p_last_cleared_seq));
  return r;
end $$;

create or replace function public.admin_add_split(p_runner uuid, p_label text, p_km numeric, p_elapsed_seconds int,
  p_source text default 'manual', p_admin_token text default null)
returns public.splits
language plpgsql security definer set search_path = public as $$
declare ev uuid := runner_event(p_runner); actor text; s splits%rowtype;
begin
  actor := assert_admin(ev, p_admin_token);
  insert into splits (event_id, runner_id, label, km, elapsed_seconds, source)
  values (ev, p_runner, p_label, p_km, p_elapsed_seconds, coalesce(p_source, 'manual')) returning * into s;
  perform log_admin(ev, actor, 'add_split', to_jsonb(s));
  return s;
end $$;

create or replace function public.admin_set_runner_start(p_runner uuid, p_expected_start_at timestamptz, p_admin_token text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare ev uuid := runner_event(p_runner); actor text;
begin
  actor := assert_admin(ev, p_admin_token);
  update runners set expected_start_at = p_expected_start_at where id = p_runner;
  perform log_admin(ev, actor, 'set_runner_start', jsonb_build_object('runner_id', p_runner, 'expected_start_at', p_expected_start_at));
end $$;

-- p_readiness: {"<runner_id>": {...snapshot...}} computed by the admin client.
create or replace function public.admin_lock_pledges(p_event uuid, p_readiness jsonb default null, p_admin_token text default null)
returns public.events
language plpgsql security definer set search_path = public as $$
declare actor text; e events%rowtype; k text;
begin
  actor := assert_admin(p_event, p_admin_token);
  update events set pledges_locked_at = coalesce(pledges_locked_at, now()),
    status = case when status in ('setup', 'open') then 'locked' else status end
  where id = p_event returning * into e;
  if p_readiness is not null then
    for k in select jsonb_object_keys(p_readiness) loop
      update runners set readiness_at_lock = p_readiness -> k where id = k::uuid and event_id = p_event and readiness_at_lock is null;
    end loop;
  end if;
  perform log_admin(p_event, actor, 'lock_pledges', null);
  return e;
end $$;

create or replace function public.admin_unlock_pledges(p_event uuid, p_admin_token text default null)
returns public.events
language plpgsql security definer set search_path = public as $$
declare actor text; e events%rowtype;
begin
  actor := assert_admin(p_event, p_admin_token);
  update events set pledges_locked_at = null, status = 'open' where id = p_event and status <> 'finalised' returning * into e;
  update runners set readiness_at_lock = null where event_id = p_event;
  perform log_admin(p_event, actor, 'unlock_pledges', null);
  return e;
end $$;

create or replace function public.admin_set_flag_off(p_event uuid, p_flag_off_at timestamptz, p_admin_token text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare actor text;
begin
  actor := assert_admin(p_event, p_admin_token);
  update events set flag_off_at = p_flag_off_at where id = p_event;
  perform log_admin(p_event, actor, 'set_flag_off', jsonb_build_object('flag_off_at', p_flag_off_at));
end $$;

-- After an automatic lock (nobody pressed the button), the first runner/admin client fills the frozen snapshot.
create or replace function public.set_readiness_snapshot_if_null(p_runner uuid, p_snapshot jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare ev uuid := runner_event(p_runner);
begin
  if not (is_event_admin(ev) or is_runner_self(p_runner)) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if pledges_open(ev) then raise exception 'Pledges are still open' using errcode = 'P0001'; end if;
  update runners set readiness_at_lock = p_snapshot where id = p_runner and readiness_at_lock is null;
end $$;

create or replace function public.admin_finalise(p_event uuid, p_admin_token text default null) returns public.events
language plpgsql security definer set search_path = public as $$
declare actor text; e events%rowtype;
begin
  actor := assert_admin(p_event, p_admin_token);
  if exists (select 1 from results where event_id = p_event and status in ('pending', 'running')) then
    raise exception 'Every runner needs a final status first' using errcode = 'P0001';
  end if;
  update events set status = 'finalised', finalised_at = now(), pledges_locked_at = coalesce(pledges_locked_at, now())
  where id = p_event returning * into e;
  perform log_admin(p_event, actor, 'finalise', null);
  return e;
end $$;

create or replace function public.admin_unfinalise(p_event uuid, p_admin_token text default null) returns public.events
language plpgsql security definer set search_path = public as $$
declare actor text; e events%rowtype;
begin
  actor := assert_admin(p_event, p_admin_token);
  update events set status = 'locked', finalised_at = null where id = p_event and status = 'finalised' returning * into e;
  perform log_admin(p_event, actor, 'unfinalise', null);
  return e;
end $$;

-- ===== Runner self-service =====

create or replace function public.update_my_runner_settings(p_runner uuid, p_consent boolean default null,
  p_self_stake_cents int default null, p_unreleased_destination text default null)
returns public.runners
language plpgsql security definer set search_path = public as $$
declare r runners%rowtype;
begin
  if not (is_runner_self(p_runner) or is_event_admin(runner_event(p_runner))) then
    raise exception 'Only the runner can change these settings' using errcode = '42501';
  end if;
  update runners set
    consent_at = case when p_consent is true then coalesce(consent_at, now())
                      when p_consent is false then null else consent_at end,
    self_stake_amount = coalesce(p_self_stake_cents, self_stake_amount),
    unreleased_destination = coalesce(p_unreleased_destination, unreleased_destination)
  where id = p_runner returning * into r;
  return r;
end $$;

-- Lock down: no direct execute on internal helpers for anon.
revoke execute on function public.log_admin(uuid, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.assert_admin(uuid, text) from public, anon, authenticated;
