alter table public.events enable row level security;
alter table public.event_secrets enable row level security;
alter table public.admin_tokens enable row level security;
alter table public.runners enable row level security;
alter table public.checkpoints enable row level security;
alter table public.time_gates enable row level security;
alter table public.participants enable row level security;
alter table public.participant_secrets enable row level security;
alter table public.pledges enable row level security;
alter table public.predictions enable row level security;
alter table public.results enable row level security;
alter table public.splits enable row level security;
alter table public.cheers enable row level security;
alter table public.training_logs enable row level security;
alter table public.admin_actions enable row level security;
-- event_secrets, participant_secrets, admin_tokens: no policies → client can never read them.

-- Reads: members of the event only.
create policy read_events on public.events for select using (is_member(id));
create policy read_runners on public.runners for select using (is_member(event_id));
create policy read_checkpoints on public.checkpoints for select using (is_member(event_id));
create policy read_time_gates on public.time_gates for select using (is_member(event_id));
create policy read_participants on public.participants for select using (is_member(event_id));
create policy read_pledges on public.pledges for select using (is_member(event_id));
create policy read_predictions on public.predictions for select using (is_member(event_id));
create policy read_results on public.results for select using (is_member(event_id));
create policy read_splits on public.splits for select using (is_member(event_id));
create policy read_cheers on public.cheers for select using (is_member(event_id) and (not hidden or is_event_admin(event_id)));
create policy read_training on public.training_logs for select using (is_member(event_id) and (not hidden or is_event_admin(event_id) or is_runner_self(runner_id)));
create policy read_admin_actions on public.admin_actions for select using (is_event_admin(event_id));

-- Admin writes on setup tables (results/splits/lock go through logged RPCs).
create policy admin_update_events on public.events for update using (is_event_admin(id)) with check (is_event_admin(id));
create policy admin_write_runners on public.runners for all using (is_event_admin(event_id)) with check (is_event_admin(event_id));
create policy admin_write_checkpoints on public.checkpoints for all using (is_event_admin(event_id)) with check (is_event_admin(event_id));
create policy admin_write_time_gates on public.time_gates for all using (is_event_admin(event_id)) with check (is_event_admin(event_id));
create policy admin_update_participants on public.participants for update using (is_event_admin(event_id)) with check (is_event_admin(event_id));

-- Pledges / predictions: your own only (window + cap enforced by triggers).
create policy own_pledges_ins on public.pledges for insert with check (participant_id = my_participant_id(event_id));
create policy own_pledges_upd on public.pledges for update using (participant_id = my_participant_id(event_id)) with check (participant_id = my_participant_id(event_id));
create policy own_pledges_del on public.pledges for delete using (participant_id = my_participant_id(event_id));
create policy own_predictions_ins on public.predictions for insert with check (participant_id = my_participant_id(event_id));
create policy own_predictions_upd on public.predictions for update using (participant_id = my_participant_id(event_id)) with check (participant_id = my_participant_id(event_id));
create policy own_predictions_del on public.predictions for delete using (participant_id = my_participant_id(event_id));

-- Cheers: post as yourself; delete your own; admins can hide/delete any.
create policy own_cheers_ins on public.cheers for insert with check (participant_id = my_participant_id(event_id));
create policy own_cheers_del on public.cheers for delete using (participant_id = my_participant_id(event_id) or is_event_admin(event_id));
create policy admin_cheers_upd on public.cheers for update using (is_event_admin(event_id)) with check (is_event_admin(event_id));

-- Training logs: the runner themselves or an admin.
create policy training_ins on public.training_logs for insert
  with check (is_member(event_id) and (is_runner_self(runner_id) or is_event_admin(event_id)));
create policy training_upd on public.training_logs for update
  using (is_runner_self(runner_id) or is_event_admin(event_id))
  with check (is_runner_self(runner_id) or is_event_admin(event_id));
create policy training_del on public.training_logs for delete
  using (is_runner_self(runner_id) or is_event_admin(event_id));

-- Realtime
alter publication supabase_realtime add table public.results, public.pledges, public.splits, public.training_logs,
  public.cheers, public.checkpoints, public.events, public.runners, public.time_gates, public.participants, public.predictions;
