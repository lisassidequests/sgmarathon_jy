import { cutoffReadiness, resolveStart, timeReadiness, type Readiness } from '../domain/training/readiness';
import { sgtDateString } from '../domain/time';
import { toCheckpoint, toLog, type RunnerRow } from './rows';
import { todaySGT } from './format';
import type { EventData } from './store';

/** Live readiness. `asOfLock` restricts to logs that existed when pledges locked. */
export function computeReadiness(d: EventData, runner: RunnerRow, asOfLock?: Date): Readiness {
  let logs = d.logs.filter((l) => l.runner_id === runner.id);
  if (asOfLock) logs = logs.filter((l) => new Date(l.created_at) <= asOfLock);
  const asOf = asOfLock ? sgtDateString(asOfLock) : todaySGT();
  const domainLogs = logs.map(toLog);
  if (runner.kind === 'cutoff') {
    const flagOffAt = new Date(d.event.flag_off_at);
    return cutoffReadiness({
      logs: domainLogs,
      checkpoints: d.checkpoints.map(toCheckpoint),
      raceDay: flagOffAt,
      start: resolveStart(
        { flagOffAt, penStartTimes: d.event.pen_start_times ?? {} },
        { startPen: runner.start_pen, expectedStartAt: runner.expected_start_at ? new Date(runner.expected_start_at) : null },
      ),
      asOf,
      fallback: 'walk',
    });
  }
  return timeReadiness({
    logs: domainLogs,
    gates: d.gates.filter((g) => g.runner_id === runner.id).map((g) => ({ id: g.id, isFinishGate: g.is_finish_gate, targetSeconds: g.target_seconds })),
    halfSeconds: runner.half_seconds,
    asOf,
  });
}

/** What pledgers should see: the frozen snapshot once locked, else live. */
export function displayedReadiness(d: EventData, runner: RunnerRow, pledgesOpen: boolean): { readiness: Readiness; frozen: boolean; needsSnapshot: boolean } {
  if (pledgesOpen) return { readiness: computeReadiness(d, runner), frozen: false, needsSnapshot: false };
  if (runner.readiness_at_lock) return { readiness: runner.readiness_at_lock as Readiness, frozen: true, needsSnapshot: false };
  const lockAt = new Date(d.event.pledges_locked_at ?? d.event.flag_off_at);
  return { readiness: computeReadiness(d, runner, lockAt), frozen: true, needsSnapshot: true };
}
