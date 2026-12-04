-- Real event. Admin passphrase is set separately (see README); change it in Admin → Event.
do $$
declare ev uuid; j uuid; a uuid; g record; i int := 0;
begin
  insert into events (name, join_code, flag_off_at, charity_name, charity_url, pen_start_times, status)
  values ('BYD Singapore International Marathon 2026', 'JNJHJY', '2026-12-06 04:30:00+08', 'MDDI for Good',
          'https://www.giving.sg/donate/campaign/mddi-for-good-EOY-donation-drive', '{"A":"04:27","B":"04:29","C":"04:32","D":"04:37","E":"04:42","F":"04:47","G":"04:52","H":"04:57","I":"05:10"}'::jsonb, 'open')
  returning id into ev;

  insert into checkpoints (event_id, seq, name, km, nominal_cutoff, is_finish) values
    (ev, 1, 'West Coast Highway U-Turn', 9.46, '06:49', false),
    (ev, 2, 'Marina Barrage', 16.8, '08:02', false),
    (ev, 3, 'ECP Service Rd, Carpark D5', 24.6, '09:19', false),
    (ev, 4, 'Meadows Carpark', 35.2, '11:05', false),
    (ev, 5, 'Republic Ave – Nicoll Hwy', 38.5, '11:38', false),
    (ev, 6, 'Finish', 42.195, null, true);

  insert into runners (event_id, name, kind, start_pen, sort_order) values (ev, 'Jasmine', 'cutoff', 'F', 1) returning id into j;
  insert into runners (event_id, name, kind, start_pen, sort_order) values (ev, 'Aaron', 'time', 'F', 2) returning id into a;

  insert into time_gates (event_id, runner_id, seq, label, target_seconds, is_finish_gate) values
    (ev, a, 1, 'Finish', null, true),
    (ev, a, 2, 'Sub-5:30', 19799, false),
    (ev, a, 3, 'Sub-5:00', 17999, false),
    (ev, a, 4, 'Sub-4:45', 17099, false),
    (ev, a, 5, 'Sub-4:30', 16199, false),
    (ev, a, 6, 'Sub-4:15', 15299, false),
    (ev, a, 7, 'Sub-4:00', 14399, false),
    (ev, a, 8, 'Sub-3:45', 13499, false);
end $$;
