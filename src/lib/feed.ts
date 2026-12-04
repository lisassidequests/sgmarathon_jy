import { formatSGD } from '../domain/money';
import { formatHMS } from '../domain/time';
import { describeSession, sessionStats } from '../domain/training/sessionStats';
import { toLog } from './rows';
import { rungsFor, rungIdOf } from './rungs';
import { nameOf, type EventData } from './store';

export interface FeedItem {
  id: string;
  at: string;
  icon: string;
  text: string;
  runnerId: string | null;
  kind: 'pledge' | 'cheer' | 'training';
  trainingLogId?: string;
}

export function buildFeed(d: EventData, runnerId?: string, limit = 40): FeedItem[] {
  const items: FeedItem[] = [];
  const runnerName = (id: string | null) => d.runners.find((r) => r.id === id)?.name ?? '';
  const rungCache = new Map(d.runners.map((r) => [r.id, rungsFor(d, r.id)]));

  for (const p of d.pledges) {
    if (runnerId && p.runner_id !== runnerId) continue;
    const rung = rungCache.get(p.runner_id)?.find((r) => r.id === rungIdOf(p));
    const where = p.kind === 'jiayou' ? 'a Jiayou boost' : rung ? (rung.field === 'checkpoint_id' ? `at ${rung.label}` : `on ${rung.label}`) : '';
    items.push({ id: `p${p.id}`, at: p.created_at, icon: '💰', kind: 'pledge', runnerId: p.runner_id, text: `${nameOf(d, p.participant_id)} pledged ${formatSGD(p.amount)} to ${runnerName(p.runner_id)} ${where}` });
  }
  for (const c of d.cheers) {
    if (runnerId && c.runner_id !== runnerId) continue;
    if (c.hidden) continue;
    items.push({ id: `c${c.id}`, at: c.created_at, icon: '📣', kind: 'cheer', runnerId: c.runner_id, text: `${nameOf(d, c.participant_id)}: “${c.message}”` });
  }
  for (const l of d.logs) {
    if (l.hidden || (runnerId && l.runner_id !== runnerId)) continue;
    const runner = d.runners.find((r) => r.id === l.runner_id);
    const all = d.logs.filter((x) => x.runner_id === l.runner_id).map(toLog);
    const lines = describeSession(sessionStats(toLog(l), all, runner?.kind === 'cutoff' ? 'walk' : 'run'));
    const verb = l.activity === 'walk' ? 'walked' : 'logged';
    items.push({
      id: `t${l.id}`, at: l.created_at, icon: l.activity === 'walk' ? '🚶‍♀️' : '🏃', kind: 'training', runnerId: l.runner_id, trainingLogId: l.id,
      text: `${runner?.name} ${verb} ${Number(l.distance_km)} km in ${formatHMS(l.duration_seconds)}${lines[0] ? ` — ${lines[0]}` : ''}`,
    });
  }
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}
