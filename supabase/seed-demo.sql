-- Demo event for click-throughs. Join code DEMO26, every demo PIN is 1234, admin passphrase "demo-admin".
-- Safe to re-run: deletes and recreates only the DEMO26 event. Never touches JNJHJY.
do $$
declare ev uuid; j uuid; a uuid; cp uuid[]; g uuid[]; p uuid[] := '{}'; pid uuid; nm text; i int;
begin
  delete from events where join_code = 'DEMO26';

  insert into events (name, join_code, flag_off_at, charity_name, charity_url, pen_start_times, status)
  values ('Demo Marathon (practice)', 'DEMO26', '2026-12-06 04:30:00+08', 'MDDI for Good',
          'https://www.giving.sg/donate/campaign/mddi-for-good-EOY-donation-drive',
          '{"A":"04:27","B":"04:29","C":"04:32","D":"04:37","E":"04:42","F":"04:47","G":"04:52","H":"04:57","I":"05:10"}'::jsonb, 'open')
  returning id into ev;
  insert into event_secrets (event_id, admin_passphrase_hash) values (ev, crypt('demo-admin', gen_salt('bf')));

  insert into checkpoints (event_id, seq, name, km, nominal_cutoff, is_finish) values
    (ev, 1, 'West Coast Highway U-Turn', 9.46, '06:49', false),
    (ev, 2, 'Marina Barrage', 16.8, '08:02', false),
    (ev, 3, 'ECP Service Rd, Carpark D5', 24.6, '09:19', false),
    (ev, 4, 'Meadows Carpark', 35.2, '11:05', false),
    (ev, 5, 'Republic Ave – Nicoll Hwy', 38.5, '11:38', false),
    (ev, 6, 'Finish', 42.195, null, true);
  select array_agg(id order by seq) into cp from checkpoints where event_id = ev;

  insert into runners (event_id, name, kind, start_pen, sort_order, consent_at, self_stake_amount)
    values (ev, 'Jasmine', 'cutoff', 'F', 1, now(), 1000) returning id into j;
  insert into runners (event_id, name, kind, start_pen, sort_order, consent_at, self_stake_amount)
    values (ev, 'Aaron', 'time', 'F', 2, now(), 500) returning id into a;

  insert into time_gates (event_id, runner_id, seq, label, target_seconds, is_finish_gate) values
    (ev, a, 1, 'Finish', null, true), (ev, a, 2, 'Sub-5:30', 19799, false), (ev, a, 3, 'Sub-5:00', 17999, false),
    (ev, a, 4, 'Sub-4:45', 17099, false), (ev, a, 5, 'Sub-4:30', 16199, false), (ev, a, 6, 'Sub-4:15', 15299, false),
    (ev, a, 7, 'Sub-4:00', 14399, false), (ev, a, 8, 'Sub-3:45', 13499, false);
  select array_agg(id order by seq) into g from time_gates where runner_id = a;

  -- Eight pledgers (no auth user: claim one with "I've joined before" + PIN 1234).
  foreach nm in array array['Mei Ling', 'Darren', 'Priya', 'Wei Jie', 'Hui Min', 'Kumar', 'Shu Fen', 'Ben'] loop
    insert into participants (event_id, display_name) values (ev, nm) returning id into pid;
    insert into participant_secrets (participant_id, pin_hash) values (pid, crypt('1234', gen_salt('bf')));
    p := p || pid;
  end loop;

  insert into pledges (event_id, runner_id, participant_id, kind, amount, checkpoint_id, message) values
    (ev, j, p[1], 'milestone', 100, cp[2], 'Marina Barrage or bust!'),
    (ev, j, p[1], 'milestone', 200, cp[6], 'Finish line hug waiting'),
    (ev, j, p[2], 'milestone', 50, cp[1], null), (ev, j, p[2], 'milestone', 50, cp[2], null),
    (ev, j, p[2], 'milestone', 100, cp[3], null), (ev, j, p[2], 'milestone', 100, cp[4], null),
    (ev, j, p[2], 'milestone', 100, cp[5], null), (ev, j, p[2], 'milestone', 100, cp[6], 'Faith line, all the way'),
    (ev, j, p[3], 'milestone', 300, cp[4], 'Meadows = you are basically home'),
    (ev, j, p[5], 'milestone', 150, cp[3], null),
    (ev, j, p[7], 'milestone', 500, cp[6], 'Jiayou Jas!!');
  insert into pledges (event_id, runner_id, participant_id, kind, amount, time_gate_id, message) values
    (ev, a, p[3], 'time_gate', 200, g[1], null),
    (ev, a, p[4], 'time_gate', 250, g[3], 'Sub-5 or I keep it'),
    (ev, a, p[4], 'time_gate', 250, g[5], null),
    (ev, a, p[5], 'time_gate', 350, g[2], null),
    (ev, a, p[6], 'time_gate', 500, g[4], 'First full, go go'),
    (ev, a, p[8], 'time_gate', 200, g[1], null),
    (ev, a, p[8], 'time_gate', 300, g[7], 'Shoot for the moon');

  insert into predictions (event_id, runner_id, participant_id, checkpoint_id, finish_seconds) values
    (ev, j, p[1], cp[6], 30600), (ev, j, p[3], cp[5], null), (ev, j, p[7], cp[6], 31800);
  insert into predictions (event_id, runner_id, participant_id, finish_seconds) values
    (ev, a, p[4], 17400), (ev, a, p[6], 16800), (ev, a, p[8], 18300);

  insert into cheers (event_id, runner_id, participant_id, message) values
    (ev, j, p[1], 'So proud of you for doing this!'),
    (ev, a, p[6], 'Remember to drink at every station'),
    (ev, null, p[2], 'Both of you, jiayou!!');

  -- Six weeks of training for each runner.
  for i in 0..17 loop
    insert into training_logs (event_id, runner_id, source, run_date, activity, distance_km, duration_seconds, avg_pace_s, avg_hr, effort, feeling)
    values (ev, j, 'manual', date '2026-12-03' - i * 2 - (i / 3),
            case when i % 3 = 0 then 'long' else 'walk' end,
            round((case when i % 3 = 0 then 12 + (17 - i) * 0.9 else 5 + (i % 4) end)::numeric, 2),
            round((case when i % 3 = 0 then 12 + (17 - i) * 0.9 else 5 + (i % 4) end) * (560 - (17 - i) * 2))::int,
            560 - (17 - i) * 2, 120 + i % 10, 2 + i % 3, case when i % 5 = 0 then 'tired' else 'good' end);
    insert into training_logs (event_id, runner_id, source, run_date, activity, distance_km, duration_seconds, avg_pace_s, avg_hr, effort)
    values (ev, a, 'manual', date '2026-12-02' - i * 2 - (i / 4),
            case when i % 4 = 0 then 'long' when i % 4 = 2 then 'tempo' else 'easy' end,
            round((case when i % 4 = 0 then 14 + (17 - i) * 0.8 when i % 4 = 2 then 8 else 6 end)::numeric, 2),
            round((case when i % 4 = 0 then 14 + (17 - i) * 0.8 when i % 4 = 2 then 8 else 6 end)
                  * (case when i % 4 = 2 then 330 else 380 end - (17 - i)))::int,
            case when i % 4 = 2 then 330 else 380 end - (17 - i), 145 + i % 12, 2 + i % 4);
  end loop;
end $$;
