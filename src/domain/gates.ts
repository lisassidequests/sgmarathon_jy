import type { Checkpoint, Result, TimeGate } from './types';
import { formatHMS } from './time';

export interface GateDraft {
  label: string;
  targetSeconds: number | null;
  isFinishGate: boolean;
  isPbGate: boolean;
}

const hm = (sec: number) => {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}`;
};
const finishGate: GateDraft = { label: 'Finish', targetSeconds: null, isFinishGate: true, isPbGate: false };
const subGate = (roundSeconds: number): GateDraft => ({
  label: `Sub-${hm(roundSeconds)}`,
  targetSeconds: roundSeconds - 1,
  isFinishGate: false,
  isPbGate: false,
});

/** Default first-marathon ladder (§3.1b), easiest first. */
export function defaultLadder(): GateDraft[] {
  const rounds = ['5:30', '5:00', '4:45', '4:30', '4:15', '4:00', '3:45'].map((t) => {
    const [h, m] = t.split(':').map(Number);
    return (h * 60 + m) * 60;
  });
  return [finishGate, ...rounds.map(subGate)];
}

const roundTo = (sec: number, step: number) => Math.round(sec / step) * step;

/** Predicted full = half × 2.2; gates at +30, +15, 0, −10, −20 min, rounded to 5 min, then −1s. */
export function generateFromHalf(halfSeconds: number): GateDraft[] {
  const predicted = roundTo(halfSeconds * 2.2, 300);
  return [finishGate, ...[30, 15, 0, -10, -20].map((min) => subGate(predicted + min * 60))];
}

/** Gates at PB +30, +15, +5, PB, −5, −10, −15 min. PB gate must strictly beat the PB. Non-PB gates round to the minute. */
export function generateAroundPb(pbSeconds: number): GateDraft[] {
  const gates: GateDraft[] = [finishGate];
  for (const min of [30, 15, 5, 0, -5, -10, -15]) {
    if (min === 0) {
      gates.push({ label: `★ PB (${formatHMS(pbSeconds)})`, targetSeconds: pbSeconds - 1, isFinishGate: false, isPbGate: true });
    } else {
      gates.push(subGate(roundTo(pbSeconds + min * 60, 60)));
    }
  }
  return gates;
}

/** Easiest first: Finish gate, then slowest target to fastest. */
export function sortGatesEasiestFirst<T extends { isFinishGate: boolean; targetSeconds: number | null }>(gates: T[]): T[] {
  return [...gates].sort((a, b) => {
    if (a.isFinishGate !== b.isFinishGate) return a.isFinishGate ? -1 : 1;
    return (b.targetSeconds ?? 0) - (a.targetSeconds ?? 0);
  });
}

/** Gate cleared iff official finish and (Finish gate or chip time ≤ target). */
export function isGateCleared(gate: Pick<TimeGate, 'isFinishGate' | 'targetSeconds'>, result: Result | undefined): boolean {
  if (!result || result.status !== 'finished' || result.finishSeconds == null) return false;
  if (gate.isFinishGate) return true;
  return gate.targetSeconds != null && result.finishSeconds <= gate.targetSeconds;
}

/** Checkpoint cleared iff confirmed (seq ≤ last_cleared_seq) or the runner officially finished. */
export function isCheckpointCleared(cp: Pick<Checkpoint, 'seq'>, result: Result | undefined): boolean {
  if (!result) return false;
  if (result.status === 'finished') return true;
  if (result.status === 'dns') return false;
  return cp.seq <= result.lastClearedSeq;
}
