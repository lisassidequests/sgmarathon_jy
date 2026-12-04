// Row shapes as stored in Supabase, plus mappers to the pure domain types.
import type { Checkpoint, Pledge, Result, Runner, TimeGate } from '../domain/types';
import type { TrainingLog } from '../domain/training/model';

export interface EventRow {
  id: string; name: string; join_code: string; flag_off_at: string; pledges_locked_at: string | null;
  pen_start_times: Record<string, string>; charity_name: string; charity_url: string | null;
  charity_collection: 'self' | 'organiser'; pledge_cap_cents: number;
  status: 'setup' | 'open' | 'locked' | 'live' | 'finalised'; finalised_at: string | null;
}
export interface RunnerRow {
  id: string; event_id: string; name: string; kind: 'cutoff' | 'time'; pb_seconds: number | null; half_seconds: number | null;
  start_pen: string; expected_start_at: string | null; readiness_at_lock: unknown; unreleased_destination: 'charity' | 'refund';
  self_stake_amount: number; consent_at: string | null; bib: string | null; sort_order: number;
}
export interface CheckpointRow { id: string; event_id: string; seq: number; name: string; km: number | string; nominal_cutoff: string | null; is_finish: boolean }
export interface TimeGateRow { id: string; event_id: string; runner_id: string; seq: number; label: string; target_seconds: number | null; is_finish_gate: boolean; is_pb_gate: boolean }
export interface ParticipantRow { id: string; event_id: string; display_name: string; auth_user_id: string | null; is_admin: boolean; runner_id: string | null; created_at: string }
export interface PledgeRow { id: string; event_id: string; runner_id: string; participant_id: string; kind: 'milestone' | 'time_gate' | 'jiayou'; amount: number; checkpoint_id: string | null; time_gate_id: string | null; message: string | null; created_at: string; updated_at: string }
export interface PredictionRow { id: string; event_id: string; runner_id: string; participant_id: string; checkpoint_id: string | null; finish_seconds: number | null; updated_at: string }
export interface ResultRow { runner_id: string; event_id: string; status: Result['status']; last_cleared_seq: number; finish_seconds: number | null; updated_by: string | null; updated_at: string }
export interface SplitRow { id: string; runner_id: string; label: string; km: number | string | null; elapsed_seconds: number | null; source: string; recorded_at: string }
export interface CheerRow { id: string; event_id: string; runner_id: string | null; participant_id: string; message: string; training_log_id: string | null; hidden: boolean; created_at: string }
export interface TrainingLogRow {
  id: string; event_id: string; runner_id: string; posted_by_participant_id: string | null; source: 'screenshot' | 'manual';
  run_date: string; start_time: string | null; activity: TrainingLog['activity']; distance_km: number | string; duration_seconds: number;
  avg_pace_s: number | null; avg_hr: number | null; cadence: number | null; elev_m: number | null; kcal: number | null; splits: unknown;
  effort: number | null; feeling: string | null; notes: string | null; image_paths: string[]; ai_extracted: unknown; hidden: boolean;
  created_at: string; updated_at: string;
}

export const toRunner = (r: RunnerRow, participants: ParticipantRow[]): Runner => ({
  id: r.id, name: r.name, kind: r.kind, unreleasedDestination: r.unreleased_destination, selfStakeCents: r.self_stake_amount,
  participantId: participants.find((p) => p.runner_id === r.id)?.id ?? null,
});
export const toCheckpoint = (c: CheckpointRow): Checkpoint => ({
  id: c.id, seq: c.seq, name: c.name, km: Number(c.km), nominalCutoff: c.nominal_cutoff ? c.nominal_cutoff.slice(0, 5) : null, isFinish: c.is_finish,
});
export const toGate = (g: TimeGateRow): TimeGate => ({
  id: g.id, runnerId: g.runner_id, seq: g.seq, label: g.label, targetSeconds: g.target_seconds, isFinishGate: g.is_finish_gate, isPbGate: g.is_pb_gate,
});
export const toPledge = (p: PledgeRow): Pledge => ({
  id: p.id, runnerId: p.runner_id, participantId: p.participant_id, kind: p.kind, amountCents: p.amount, checkpointId: p.checkpoint_id, timeGateId: p.time_gate_id,
});
export const toResult = (r: ResultRow): Result => ({ runnerId: r.runner_id, status: r.status, lastClearedSeq: r.last_cleared_seq, finishSeconds: r.finish_seconds });
export const toLog = (l: TrainingLogRow): TrainingLog => ({
  id: l.id, runDate: l.run_date, startTime: l.start_time ? l.start_time.slice(0, 5) : null, activity: l.activity,
  distanceKm: Number(l.distance_km), durationSeconds: l.duration_seconds, createdAt: l.created_at, hidden: l.hidden,
});
