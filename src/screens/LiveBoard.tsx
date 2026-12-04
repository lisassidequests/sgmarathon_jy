import { Link } from 'react-router-dom';
import { formatSGD } from '../domain/money';
import { liveTotals } from '../domain/settlement';
import { formatHMS } from '../domain/time';
import { buildFeed } from '../lib/feed';
import { fmtDateTime } from '../lib/format';
import { toRunner } from '../lib/rows';
import { rungsFor } from '../lib/rungs';
import { STATUS_LABEL, STATUS_TONE } from '../lib/status';
import { settlementInput, useData, useStore } from '../lib/store';
import { Card, Pill, Stat } from '../components/ui';
import { Feed } from '../components/Feed';
import { CheerBox } from '../components/CheerBox';
import { InstallHint } from '../components/InstallHint';

export default function LiveBoard() {
  const d = useData();
  const { pledgesOpen, now } = useStore();
  const input = settlementInput(d);
  const flagOff = new Date(d.event.flag_off_at);
  const msLeft = flagOff.getTime() - now;

  return (
    <div className="space-y-4">
      <Card className={pledgesOpen ? 'bg-gradient-to-br from-red-600 to-orange-500 text-white ring-0' : ''}>
        {pledgesOpen ? (
          <>
            <p className="text-sm opacity-90">Pledges lock at flag-off</p>
            <p className="text-2xl font-extrabold">{fmtDateTime(flagOff)}</p>
            <p className="text-sm opacity-90">{countdown(msLeft)} left · max {formatSGD(d.event.pledge_cap_cents)} per person per runner</p>
          </>
        ) : d.event.status === 'finalised' ? (
          <p className="font-semibold">🏅 Results are final. <Link className="text-red-700 underline" to="/settlement">See who owes what →</Link></p>
        ) : (
          <p className="font-semibold">🔒 Pledges are locked. Follow the race live below.</p>
        )}
      </Card>

      {d.runners.map((r) => {
        const runner = toRunner(r, d.participants);
        const t = liveTotals(runner, input);
        const res = d.results.find((x) => x.runner_id === r.id);
        const status = res?.status ?? 'pending';
        const rungs = rungsFor(d, r.id);
        const lastCleared = [...rungs].reverse().find((x) => x.cleared);
        const next = rungs.find((x) => x.id === t.nextRungId);
        const pledgers = new Set(d.pledges.filter((p) => p.runner_id === r.id).map((p) => p.participant_id)).size;
        const clearedCount = rungs.filter((x) => x.cleared).length;
        return (
          <Link key={r.id} to={`/runner/${r.id}`} className="block">
            <Card className="transition hover:ring-red-300">
              <div className="mb-3 flex items-start justify-between">
                <div>
                  <h2 className="text-xl font-extrabold">{r.name} {r.kind === 'cutoff' ? '🚶‍♀️' : '🏃'}</h2>
                  <p className="text-xs text-stone-500">{r.kind === 'cutoff' ? 'Goal: beat every cut-off' : 'Goal: best possible time'} · Pen {r.start_pen}</p>
                </div>
                <div className="text-right">
                  {!r.consent_at ? <Pill tone="amber">Pending consent</Pill> : <Pill tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Pill>}
                </div>
              </div>

              {status === 'finished' && res?.finish_seconds && (
                <p className="mb-3 rounded-xl bg-green-50 p-3 text-sm text-green-900">
                  🏁 {r.name} finished in <b>{formatHMS(res.finish_seconds)}</b>. {clearedCount} of {rungs.length} {r.kind === 'time' ? 'gates' : 'checkpoints'} cleared, <b>{formatSGD(t.unlockedCents)}</b> unlocked.
                </p>
              )}
              {r.kind === 'cutoff' && status !== 'finished' && (
                <div className="mb-3 grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-xl bg-stone-50 p-2">
                    <div className="text-xs text-stone-500">Last cleared</div>
                    <div className="font-semibold">{lastCleared?.label ?? '—'}</div>
                  </div>
                  <div className="rounded-xl bg-amber-50 p-2">
                    <div className="text-xs text-stone-500">Next</div>
                    <div className="font-semibold">{next?.label ?? '—'}</div>
                    {next && <div className="text-xs text-stone-600">{next.sub.split(' · ')[1] ?? ''}</div>}
                  </div>
                </div>
              )}
              {r.kind === 'cutoff' && next && status !== 'finished' && (
                <p className="mb-3 text-sm font-semibold text-amber-800">{formatSGD(t.nextRungCents)} unlocks at the next cut-off</p>
              )}
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-orange-50/60 p-2">
                <Stat label="Unlocked" value={formatSGD(t.unlockedCents)} tone="text-green-700" />
                <Stat label="Still at stake" value={formatSGD(t.atStakeCents)} />
                <Stat label={`To ${d.event.charity_name}`} value={formatSGD(t.toCharityCents)} tone="text-sky-700" />
              </div>
              <p className="mt-2 text-xs text-stone-500">{pledgers} {pledgers === 1 ? 'person has' : 'people have'} pledged · tap for the ladder →</p>
            </Card>
          </Link>
        );
      })}

      <Card>
        <h3 className="mb-2 font-bold">Live feed</h3>
        <CheerBox runnerId={null} placeholder="Cheer both runners…" />
        <Feed items={buildFeed(d)} />
      </Card>
      <InstallHint />
    </div>
  );
}

function countdown(ms: number) {
  if (ms <= 0) return '0m';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : `${h}h ${m}m`;
}
