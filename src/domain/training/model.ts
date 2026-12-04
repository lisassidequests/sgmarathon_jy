export type Activity = 'easy' | 'long' | 'tempo' | 'intervals' | 'walk' | 'other';

export interface TrainingLog {
  id: string;
  runDate: string; // YYYY-MM-DD (SGT)
  startTime?: string | null; // HH:MM
  activity?: Activity | null;
  distanceKm: number;
  durationSeconds: number;
  createdAt?: string; // ISO
  hidden?: boolean;
}

export type Category = 'walk' | 'run';

/** walk vs run for charts/comparisons; unspecified activity falls back to the runner's default. */
export const categoryOf = (log: TrainingLog, fallback: Category): Category =>
  log.activity === 'walk' ? 'walk' : log.activity ? 'run' : fallback;

export const paceOf = (log: Pick<TrainingLog, 'distanceKm' | 'durationSeconds'>) => log.durationSeconds / log.distanceKm;

/** Chronological order: date, then start time, then created. */
export const chrono = (a: TrainingLog, b: TrainingLog) =>
  a.runDate.localeCompare(b.runDate) ||
  (a.startTime ?? '').localeCompare(b.startTime ?? '') ||
  (a.createdAt ?? '').localeCompare(b.createdAt ?? '');

/** Monday (YYYY-MM-DD) of the ISO week containing the date. */
export function weekStart(date: string): string {
  const d = new Date(date + 'T00:00:00Z');
  const dow = (d.getUTCDay() + 6) % 7; // Mon=0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
