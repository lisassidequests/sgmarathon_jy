import { categoryOf, chrono, paceOf, type Category, type TrainingLog } from './model';

export interface SessionStats {
  paceSeconds: number;
  /** Positive = faster than the runner's usual (earlier same-category sessions). null if no history. */
  secPerKmFasterThanUsual: number | null;
  /** 1 = longest so far (as of this session). */
  distanceRank: number;
  records: ('longest_distance' | 'fastest_pace_5k_plus' | 'longest_duration')[];
  isFirst: boolean;
}

export function sessionStats(log: TrainingLog, allLogs: TrainingLog[], fallback: Category = 'run'): SessionStats {
  const visible = allLogs.filter((l) => !l.hidden && l.id !== log.id);
  const earlier = visible.filter((l) => chrono(l, log) < 0);
  const cat = categoryOf(log, fallback);
  const sameCat = earlier.filter((l) => categoryOf(l, fallback) === cat);
  const pace = paceOf(log);

  let faster: number | null = null;
  if (sameCat.length) {
    const km = sameCat.reduce((s, l) => s + l.distanceKm, 0);
    const sec = sameCat.reduce((s, l) => s + l.durationSeconds, 0);
    faster = Math.round(sec / km - pace);
  }

  const records: SessionStats['records'] = [];
  if (earlier.length) {
    if (log.distanceKm > Math.max(...earlier.map((l) => l.distanceKm))) records.push('longest_distance');
    if (log.durationSeconds > Math.max(...earlier.map((l) => l.durationSeconds))) records.push('longest_duration');
    const prev5k = sameCat.filter((l) => l.distanceKm >= 5);
    if (log.distanceKm >= 5 && prev5k.length && pace < Math.min(...prev5k.map(paceOf))) records.push('fastest_pace_5k_plus');
  }

  return {
    paceSeconds: pace,
    secPerKmFasterThanUsual: faster,
    distanceRank: earlier.filter((l) => l.distanceKm > log.distanceKm).length + 1,
    records,
    isFirst: earlier.length === 0,
  };
}

const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

/** Short human lines for a session card. */
export function describeSession(s: SessionStats): string[] {
  const out: string[] = [];
  if (s.isFirst) out.push('First session logged 🎉');
  if (s.secPerKmFasterThanUsual != null && Math.abs(s.secPerKmFasterThanUsual) >= 3) {
    const v = Math.abs(s.secPerKmFasterThanUsual);
    out.push(s.secPerKmFasterThanUsual > 0 ? `${v} sec/km faster than usual` : `${v} sec/km easier than usual`);
  }
  if (s.records.includes('longest_distance')) out.push('Longest session yet 🔥');
  else if (!s.isFirst && s.distanceRank <= 3) out.push(`${ordinal(s.distanceRank)}-longest session yet`);
  if (s.records.includes('fastest_pace_5k_plus')) out.push('Fastest pace for 5 km+ ⚡');
  if (s.records.includes('longest_duration') && !s.records.includes('longest_distance')) out.push('Longest time on feet yet');
  return out;
}
