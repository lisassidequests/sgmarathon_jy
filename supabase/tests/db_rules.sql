-- Database rule tests (acceptance #2, #4, #6). Runs inside one DO block and ALWAYS rolls back by
-- raising at the end: a final error "ALL DB TESTS PASSED (n)" means success; any other error is a failure.
-- Run with: Supabase SQL editor / MCP execute_sql, or psql "$DB_URL" -f supabase/tests/db_rules.sql
do $test$
declare
  ev uuid; jas uuid; aar uuid; cp4 uuid; g430 uuid; g500 uuid;
  u_bob uuid := gen_random_uuid(); u_cat uuid := gen_random_uuid(); u_adm uuid := gen_random_uuid(); u_dan uuid := gen_random_uuid();
  p_bob uuid; p_cat uuid; pl uuid; tok text; n int := 0; cnt int; code text := 'TEST' || substr(md5(random()::text), 1, 6);

begin
  -- ---------- setup (as postgres) ----------
  insert into auth.users (id, aud, role) values (u_bob, 'authenticated', 'authenticated'), (u_cat, 'authenticated', 'authenticated'), (u_adm, 'authenticated', 'authenticated'), (u_dan, 'authenticated', 'authenticated');
  insert into events (name, join_code, flag_off_at) values ('TEST', code, now() + interval '1 day') returning id into ev;
  insert into event_secrets values (ev, extensions.crypt('test-pass-123', extensions.gen_salt('bf')));
  insert into checkpoints (event_id, seq, name, km, is_finish) values (ev, 4, 'Meadows', 35.2, false) returning id into cp4;
  insert into runners (event_id, name, kind) values (ev, 'J', 'cutoff') returning id into jas;
  insert into runners (event_id, name, kind) values (ev, 'A', 'time') returning id into aar;
  insert into time_gates (event_id, runner_id, seq, label, target_seconds) values (ev, aar, 5, 'Sub-4:30', 16199) returning id into g430;
  insert into time_gates (event_id, runner_id, seq, label, target_seconds) values (ev, aar, 3, 'Sub-5:00', 17999) returning id into g500;

  -- helper: become a user
  perform set_config('role', 'authenticated', true);

  perform set_config('request.jwt.claims', json_build_object('sub', u_adm, 'role', 'authenticated')::text, true);
  select count(*) into cnt from events where id = ev;
  if cnt <> 0 then raise exception 'FAIL: non-member can read event'; end if; n := n + 1;
  perform join_event(code, 'Admin', '1111');
  perform claim_admin(ev, 'test-pass-123'); n := n + 1;
  perform update_my_runner_settings(aar, true);

  perform set_config('request.jwt.claims', json_build_object('sub', u_bob, 'role', 'authenticated')::text, true);
  select id into p_bob from join_event(code, 'Bob', '1234');
  select count(*) into cnt from events where id = ev;
  if cnt <> 1 then raise exception 'FAIL: member cannot read event'; end if; n := n + 1;

  -- #6 consent gate
  begin
    insert into pledges (event_id, runner_id, participant_id, kind, amount, checkpoint_id) values (ev, jas, p_bob, 'milestone', 100, cp4);
    raise exception 'FAIL: pledge accepted before consent';
  exception when sqlstate 'P0001' then
    if sqlerrm like 'FAIL%' then raise; end if; n := n + 1;
  end;

  -- runner settings: Bob is not the runner
  begin
    perform update_my_runner_settings(jas, true);
    raise exception 'FAIL: non-runner changed consent';
  exception when insufficient_privilege then n := n + 1;
  end;

  -- #4 cap through inserts
  insert into pledges (event_id, runner_id, participant_id, kind, amount, time_gate_id) values (ev, aar, p_bob, 'time_gate', 300, g430) returning id into pl;
  insert into pledges (event_id, runner_id, participant_id, kind, amount, time_gate_id) values (ev, aar, p_bob, 'time_gate', 200, g500);
  begin
    insert into pledges (event_id, runner_id, participant_id, kind, amount, time_gate_id) values (ev, aar, p_bob, 'time_gate', 50, g500);
    raise exception 'FAIL: cap exceeded via insert';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL%' then raise; end if; n := n + 1;
  end;
  -- cap through edit
  begin
    update pledges set amount = 350 where id = pl;
    raise exception 'FAIL: cap exceeded via edit';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL%' then raise; end if; n := n + 1;
  end;
  -- edit within cap is fine
  update pledges set amount = 250 where id = pl; n := n + 1;
  -- cap through jiayou
  update pledges set amount = 300 where id = pl;
  begin
    insert into pledges (event_id, runner_id, participant_id, kind, amount) values (ev, aar, p_bob, 'jiayou', 50);
    raise exception 'FAIL: cap exceeded via jiayou';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL%' then raise; end if; n := n + 1;
  end;
  -- 50c steps
  begin
    delete from pledges where id = pl;
    insert into pledges (event_id, runner_id, participant_id, kind, amount, time_gate_id) values (ev, aar, p_bob, 'time_gate', 120, g430);
    raise exception 'FAIL: non-50c amount accepted';
  exception when check_violation then n := n + 1;
  end;
  -- wrong rung type
  begin
    insert into pledges (event_id, runner_id, participant_id, kind, amount, checkpoint_id) values (ev, aar, p_bob, 'milestone', 50, cp4);
    raise exception 'FAIL: checkpoint pledge on time runner';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL%' then raise; end if; n := n + 1;
  end;

  -- RLS: Cat cannot pledge as Bob, or edit Bob's pledge
  perform set_config('request.jwt.claims', json_build_object('sub', u_cat, 'role', 'authenticated')::text, true);
  select id into p_cat from join_event(code, 'Cat', '9999');
  begin
    insert into pledges (event_id, runner_id, participant_id, kind, amount, time_gate_id) values (ev, aar, p_bob, 'time_gate', 50, g430);
    raise exception 'FAIL: pledged as someone else';
  exception when insufficient_privilege then n := n + 1;
  end;
  update pledges set amount = 50 where participant_id = p_bob;
  get diagnostics cnt = row_count;
  if cnt <> 0 then raise exception 'FAIL: edited someone else''s pledge'; end if; n := n + 1;
  -- name collision
  perform set_config('request.jwt.claims', json_build_object('sub', u_dan, 'role', 'authenticated')::text, true);
  begin
    perform join_event(code, 'bob', '0000');
    raise exception 'FAIL: duplicate name';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL%' then raise; end if; n := n + 1;
  end;
  -- non-admin results RPC
  begin
    perform admin_mark_cleared(jas, 1);
    raise exception 'FAIL: non-admin marked cleared';
  exception when insufficient_privilege then n := n + 1;
  end;

  -- admin token (for race-day agent) works without a session
  perform set_config('request.jwt.claims', json_build_object('sub', u_adm, 'role', 'authenticated')::text, true);
  tok := admin_create_token(ev, 'agent');
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'anon', true);
  perform admin_mark_cleared(jas, 2, tok); n := n + 1;
  begin
    perform admin_mark_cleared(jas, 3, 'jy_wrong');
    raise exception 'FAIL: bad token accepted';
  exception when insufficient_privilege then n := n + 1;
  end;

  -- #2 lock: after admin lock, create/edit/delete are rejected
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_adm, 'role', 'authenticated')::text, true);
  perform admin_lock_pledges(ev);
  perform set_config('request.jwt.claims', json_build_object('sub', u_bob, 'role', 'authenticated')::text, true);
  begin
    insert into pledges (event_id, runner_id, participant_id, kind, amount, time_gate_id) values (ev, aar, p_bob, 'time_gate', 50, g430);
    raise exception 'FAIL: insert after lock';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL%' then raise; end if; n := n + 1;
  end;
  begin
    update pledges set amount = 50 where participant_id = p_bob;
    raise exception 'FAIL: update after lock';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL%' then raise; end if; n := n + 1;
  end;
  begin
    delete from pledges where participant_id = p_bob;
    raise exception 'FAIL: delete after lock';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL%' then raise; end if; n := n + 1;
  end;

  -- #2 automatic lock at flag_off_at (no button pressed)
  perform set_config('role', 'postgres', true);
  update events set pledges_locked_at = null, status = 'open', flag_off_at = now() - interval '1 minute' where id = ev;
  perform set_config('role', 'authenticated', true);
  begin
    insert into pledges (event_id, runner_id, participant_id, kind, amount, time_gate_id) values (ev, aar, p_bob, 'time_gate', 50, g430);
    raise exception 'FAIL: insert after flag-off';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL%' then raise; end if; n := n + 1;
  end;

  raise exception 'ALL DB TESTS PASSED (%)', n;
end $test$;
