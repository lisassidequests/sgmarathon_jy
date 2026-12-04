import { isCheckpointCleared, isGateCleared, sortGatesEasiestFirst } from '../domain/gates';
import { formatHMS } from '../domain/time';
import { fmtHHMM } from './format';
import type { EventData } from './store';
import { toCheckpoint, toGate, toResult } from './rows';

export interface Rung {
  id: string;
  label: string;
  sub: string;
  cleared: boolean;
  isFinish: boolean;
  /** For pledges: which column to set. */
  field: 'checkpoint_id' | 'time_gate_id';
}

/** Rungs for a runner, easiest first (checkpoints by seq; gates Finish → fastest). */
export function rungsFor(d: EventData, runnerId: string): Rung[] {
  const runner = d.runners.find((r) => r.id === runnerId);
  if (!runner) return [];
  const resultRow = d.results.find((r) => r.runner_id === runnerId);
  const result = resultRow ? toResult(resultRow) : undefined;
  if (runner.kind === 'cutoff') {
    return d.checkpoints.map(toCheckpoint).map((c) => ({
      id: c.id,
      label: c.name,
      sub: `${c.km} km${c.nominalCutoff ? ` · cut-off ${fmtHHMM(c.nominalCutoff)}` : ''}`,
      cleared: isCheckpointCleared(c, result),
      isFinish: c.isFinish,
      field: 'checkpoint_id' as const,
    }));
  }
  return sortGatesEasiestFirst(d.gates.filter((g) => g.runner_id === runnerId).map(toGate)).map((g) => ({
    id: g.id,
    label: g.label,
    sub: g.isFinishGate ? 'any official finish' : `chip time ≤ ${formatHMS(g.targetSeconds!)}`,
    cleared: isGateCleared(g, result),
    isFinish: g.isFinishGate,
    field: 'time_gate_id' as const,
  }));
}

export const rungIdOf = (p: { checkpoint_id: string | null; time_gate_id: string | null }) => p.checkpoint_id ?? p.time_gate_id;
