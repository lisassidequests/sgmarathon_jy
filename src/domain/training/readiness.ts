import { isGateCleared } from '../gates';
import { sgtTimeOnDay } from '../time';
import { addDays, categoryOf, paceOf, type Category, type TrainingLog } from './model';
import { HALF_KM, MARATHON_KM, predictMarathon } from './riegel';

export interface StartResolution {
  startAt: Date;
  provisional: boolean;
  source: 'override' | 'pen' | 'flag_off';
}

/** Runner's expected start: override → pen wave time → main flag-off (provisional, optimistic). */
export function resolveStart(
  event: { flagOffAt: Date; penStartTimes: Record<string, string> },
  runner: { startPen: string; expectedStartAt: Date | null },
): StartResolution {
  if (runner.expectedStartAt) return { startAt: runner.expectedStartAt, provisional: false, source: 'override' };
  const pen = event.penStartTimes[runner.startPen];
  if (pen && /^\d{1,2}:\d{2}$/.test(pen)) return { startAt: sgtTimeOnDay(event.flagOffAt, pen), provisional: false, source: 'pen' };
  return { startAt: event.flagOffAt, provisional: true, source: 'flag_off' };
}

export type RAG = 'green' | 'amber' | 'red' | 'unknown';

export interface CutoffReadinessRow {
  checkpointId: string;
  name: string;
  km: number;
  cutoff: string;
  neededPaceSeconds: number;
  status: RAG;
}

export interface CutoffReadiness {
  kind: 'cutoff';
  asOf: string;
  provisional: boolean;
  startAt: string;
  sustainedPaceSeconds: number | null;
  basis: string;
  longestKm: number;
  rows: CutoffReadinessRow[];
}

export interface TimeReadiness {
  kind: 'time';
  asOf: string;
  predictedSeconds: number | null;
  basis: string;
  clearedGateIds: string[];
}

export type Readiness = CutoffReadiness | TimeReadiness;

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Thresholds: green if recent pace is ≥5% faster than needed; amber within ±5%; red otherwise. */
export function rag(sustained: number | null, needed: number): RAG {
  if (sustained == null) return 'unknown';
  if (sustained <= needed * 0.95) return 'green';
  if (sustained <= needed * 1.05) return 'amber';
  return 'red';
}

/** Needed pace (s/km) to reach a checkpoint by its nominal cut-off from the expected start. */
export function neededPace(raceDay: Date, cutoffHHMM: string, startAt: Date, km: number): number {
  const available = (sgtTimeOnDay(raceDay, cutoffHHMM).getTime() - startAt.getTime()) / 1000;
  return available / km;
}

/**
 * Jasmine: sustained walking pace = median pace of walk sessions ≥5 km in the 28 days to `asOf`
 * (falls back to all walk sessions ≥5 km, then all sessions ≥5 km, then all sessions).
 */
export function cutoffReadiness(args: {
  logs: TrainingLog[];
  checkpoints: { id: string; name: string; km: number; nominalCutoff: string | null }[];
  raceDay: Date;
  start: StartResolution;
  asOf: string; // YYYY-MM-DD
  fallback?: Category;
}): CutoffReadiness {
  const logs = args.logs.filter((l) => !l.hidden && l.runDate <= args.asOf);
  const fb = args.fallback ?? 'walk';
  const since = addDays(args.asOf, -28);
  const tiers: [string, TrainingLog[]][] = [
    ['median of walks ≥5 km in the last 4 weeks', logs.filter((l) => categoryOf(l, fb) === 'walk' && l.distanceKm >= 5 && l.runDate >= since)],
    ['median of all walks ≥5 km', logs.filter((l) => categoryOf(l, fb) === 'walk' && l.distanceKm >= 5)],
    ['median of sessions ≥5 km', logs.filter((l) => l.distanceKm >= 5)],
    ['median of all sessions', logs],
  ];
  const [basis, pool] = tiers.find(([, p]) => p.length > 0) ?? ['no sessions yet', []];
  const sustained = median(pool.map(paceOf));
  const rows = args.checkpoints
    .filter((c) => c.nominalCutoff)
    .map((c) => {
      const need = neededPace(args.raceDay, c.nominalCutoff!, args.start.startAt, c.km);
      return { checkpointId: c.id, name: c.name, km: c.km, cutoff: c.nominalCutoff!, neededPaceSeconds: Math.round(need), status: rag(sustained, need) };
    });
  return {
    kind: 'cutoff',
    asOf: args.asOf,
    provisional: args.start.provisional,
    startAt: args.start.startAt.toISOString(),
    sustainedPaceSeconds: sustained == null ? null : Math.round(sustained),
    basis,
    longestKm: logs.length ? Math.max(...logs.map((l) => l.distanceKm)) : 0,
    rows,
  };
}

/** Aaron: Riegel from best recent effort ≥10 km (+5% heat); falls back to last year's half. */
export function timeReadiness(args: {
  logs: TrainingLog[];
  gates: { id: string; isFinishGate: boolean; targetSeconds: number | null }[];
  halfSeconds: number | null;
  asOf: string;
}): TimeReadiness {
  const pool = args.logs.filter((l) => !l.hidden && l.runDate <= args.asOf && l.distanceKm >= 10);
  let predicted: number | null = null;
  let basis = 'no session of 10 km or more yet';
  if (pool.length) {
    const best = pool.reduce((b, l) => (predictMarathon(l.durationSeconds, l.distanceKm) < predictMarathon(b.durationSeconds, b.distanceKm) ? l : b));
    predicted = predictMarathon(best.durationSeconds, best.distanceKm);
    basis = `best effort ≥10 km: ${best.distanceKm} km on ${best.runDate}`;
  } else if (args.halfSeconds) {
    predicted = predictMarathon(args.halfSeconds, HALF_KM);
    basis = "last year's half marathon";
  }
  const rounded = predicted == null ? null : Math.round(predicted);
  const fake = rounded == null ? undefined : ({ runnerId: '', status: 'finished', lastClearedSeq: 0, finishSeconds: rounded } as const);
  return {
    kind: 'time',
    asOf: args.asOf,
    predictedSeconds: rounded,
    basis,
    clearedGateIds: fake ? args.gates.filter((g) => isGateCleared(g, fake)).map((g) => g.id) : [],
  };
}

export { MARATHON_KM };
