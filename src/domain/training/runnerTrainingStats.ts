import { addDays, categoryOf, chrono, paceOf, weekStart, type Category, type TrainingLog } from './model';
import { sessionStats } from './sessionStats';

export interface Badge {
  id: 'first_steps' | 'long_haul' | 'consistency' | 'speedster' | 'early_bird' | 'night_owl' | 'tapering';
  label: string;
  emoji: string;
}

export const BADGES: Record<Badge['id'], Omit<Badge, 'id'>> = {
  first_steps: { label: 'First steps', emoji: '👟' },
  long_haul: { label: 'Long haul', emoji: '🛣️' },
  consistency: { label: 'Consistency', emoji: '📅' },
  speedster: { label: 'Speedster', emoji: '⚡' },
  early_bird: { label: 'Early bird', emoji: '🌅' },
  night_owl: { label: 'Night owl', emoji: '🦉' },
  tapering: { label: 'Tapering like a pro', emoji: '🧘' },
};

export interface RunnerTrainingStats {
  totalKm: number;
  sessions: number;
  longestKm: number;
  avgPaceSeconds: number | null;
  weekly: { weekStart: string; km: number }[]; // last 8 weeks, oldest first
  paceTrend: { date: string; paceSeconds: number; category: Category }[];
  streakWeeks: number;
  badges: Badge[];
}

const QUALIFYING = 2;

export function runnerTrainingStats(allLogs: TrainingLog[], opts: { today: string; raceDate: string; fallback?: Category }): RunnerTrainingStats {
  const fb = opts.fallback ?? 'run';
  const logs = allLogs.filter((l) => !l.hidden).sort(chrono);
  const totalKm = logs.reduce((s, l) => s + l.distanceKm, 0);
  const totalSec = logs.reduce((s, l) => s + l.durationSeconds, 0);

  // Weekly km, last 8 weeks (Mon–Sun, SGT dates)
  const thisWeek = weekStart(opts.today);
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(thisWeek, -7 * (7 - i)));
  const kmByWeek = new Map<string, number>();
  const countByWeek = new Map<string, number>();
  for (const l of logs) {
    const w = weekStart(l.runDate);
    kmByWeek.set(w, (kmByWeek.get(w) ?? 0) + l.distanceKm);
    countByWeek.set(w, (countByWeek.get(w) ?? 0) + 1);
  }
  const weekly = weeks.map((w) => ({ weekStart: w, km: Math.round((kmByWeek.get(w) ?? 0) * 10) / 10 }));

  // Streak: consecutive weeks with ≥2 sessions, ending this week (or last week if this one isn't there yet)
  let w = (countByWeek.get(thisWeek) ?? 0) >= QUALIFYING ? thisWeek : addDays(thisWeek, -7);
  let streak = 0;
  while ((countByWeek.get(w) ?? 0) >= QUALIFYING) {
    streak++;
    w = addDays(w, -7);
  }
  // Best-ever run of qualifying weeks (for the Consistency badge)
  let best = 0;
  if (logs.length) {
    let run = 0;
    for (let cur = weekStart(logs[0].runDate); cur <= thisWeek; cur = addDays(cur, 7)) {
      run = (countByWeek.get(cur) ?? 0) >= QUALIFYING ? run + 1 : 0;
      best = Math.max(best, run);
    }
  }

  const badges: Badge['id'][] = [];
  if (logs.length) badges.push('first_steps');
  if (logs.some((l) => l.distanceKm >= 30)) badges.push('long_haul');
  if (best >= 4) badges.push('consistency');
  if (logs.some((l) => sessionStats(l, logs, fb).records.includes('fastest_pace_5k_plus'))) badges.push('speedster');
  if (logs.some((l) => l.startTime && l.startTime < '06:00')) badges.push('early_bird');
  if (logs.some((l) => l.startTime && l.startTime >= '21:00')) badges.push('night_owl');
  // Tapering: in the final week before the race, the last 7 days' km is < 75% of the prior 3 weeks' weekly average.
  if (opts.today >= addDays(opts.raceDate, -7)) {
    const last7 = logs.filter((l) => l.runDate > addDays(opts.today, -7) && l.runDate <= opts.today).reduce((s, l) => s + l.distanceKm, 0);
    const prior = logs.filter((l) => l.runDate > addDays(opts.today, -28) && l.runDate <= addDays(opts.today, -7)).reduce((s, l) => s + l.distanceKm, 0) / 3;
    if (prior > 0 && last7 < prior * 0.75) badges.push('tapering');
  }

  return {
    totalKm: Math.round(totalKm * 10) / 10,
    sessions: logs.length,
    longestKm: logs.length ? Math.max(...logs.map((l) => l.distanceKm)) : 0,
    avgPaceSeconds: totalKm > 0 ? Math.round(totalSec / totalKm) : null,
    weekly,
    paceTrend: logs.map((l) => ({ date: l.runDate, paceSeconds: Math.round(paceOf(l)), category: categoryOf(l, fb) })),
    streakWeeks: streak,
    badges: badges.map((id) => ({ id, ...BADGES[id] })),
  };
}
