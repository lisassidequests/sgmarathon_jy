import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatHMS } from '../domain/time';
import { formatPace } from '../domain/training/pace';
import type { Readiness } from '../domain/training/readiness';
import { runnerTrainingStats } from '../domain/training/runnerTrainingStats';
import { fmtDate, fmtHHMM, fmtTime, todaySGT } from '../lib/format';
import { toLog, type RunnerRow } from '../lib/rows';
import { useData } from '../lib/store';
import { Pill, Stat } from './ui';

// Validated categorical pair (light surface): walk = orange, run = blue.
const SERIES = { walk: '#ea580c', run: '#0369a1' } as const;

export function TrainingDashboard({ runner, readiness, frozen }: { runner: RunnerRow; readiness: Readiness; frozen: boolean }) {
  const d = useData();
  const logs = d.logs.filter((l) => l.runner_id === runner.id).map(toLog);
  const raceDate = new Date(new Date(d.event.flag_off_at).getTime() + 8 * 3600e3).toISOString().slice(0, 10);
  const s = runnerTrainingStats(logs, { today: todaySGT(), raceDate, fallback: runner.kind === 'cutoff' ? 'walk' : 'run' });

  if (!s.sessions) {
    return <p className="rounded-xl bg-stone-50 p-3 text-sm text-stone-600">No training logged yet. {runner.name}’s sessions will show up here.</p>;
  }

  const cats = [...new Set(s.paceTrend.map((p) => p.category))];
  const trend = s.paceTrend.map((p) => ({ date: p.date, [p.category]: Math.round(p.paceSeconds) }));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-1 rounded-xl bg-orange-50/60 p-2">
        <Stat label="Total km" value={s.totalKm} />
        <Stat label="Sessions" value={s.sessions} />
        <Stat label="Longest" value={`${s.longestKm} km`} />
        <Stat label="Avg pace" value={formatPace(s.avgPaceSeconds).replace('/km', '')} />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {s.streakWeeks > 0 && <Pill tone="amber">🔥 {s.streakWeeks}-week streak</Pill>}
        {s.badges.map((b) => <Pill key={b.id} tone="blue">{b.emoji} {b.label}</Pill>)}
      </div>

      <div>
        <h4 className="mb-1 text-sm font-semibold text-stone-700">Km per week (last 8 weeks)</h4>
        <div className="h-36">
          <ResponsiveContainer>
            <BarChart data={s.weekly} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#f5f5f4" />
              <XAxis dataKey="weekStart" tickFormatter={(w: string) => fmtDate(w).split(' ').slice(1).join(' ')} tick={{ fontSize: 10, fill: '#78716c' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: '#78716c' }} axisLine={false} tickLine={false} allowDecimals={false} />
              <Tooltip formatter={(v) => [`${v} km`, 'Distance']} labelFormatter={(w) => `Week of ${fmtDate(String(w))}`} cursor={{ fill: '#fff7ed' }} />
              <Bar dataKey="km" fill={SERIES[runner.kind === 'cutoff' ? 'walk' : 'run']} radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {trend.length >= 2 && (
        <div>
          <h4 className="mb-1 text-sm font-semibold text-stone-700">Pace trend (lower is faster)</h4>
          <div className="h-40">
            <ResponsiveContainer>
              <LineChart data={trend} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#f5f5f4" />
                <XAxis dataKey="date" tickFormatter={(x: string) => fmtDate(x).split(' ').slice(1).join(' ')} tick={{ fontSize: 10, fill: '#78716c' }} axisLine={false} tickLine={false} />
                <YAxis reversed domain={['dataMin - 20', 'dataMax + 20']} tickFormatter={(v: number) => formatPace(v).replace('/km', '')} tick={{ fontSize: 10, fill: '#78716c' }} axisLine={false} tickLine={false} />
                <Tooltip formatter={(v, n) => [formatPace(Number(v)), n === 'walk' ? 'Walk' : 'Run']} labelFormatter={(x) => fmtDate(String(x))} />
                {cats.length > 1 && <Legend formatter={(v) => (v === 'walk' ? 'Walks' : 'Runs')} wrapperStyle={{ fontSize: 11 }} />}
                {cats.map((c) => (
                  <Line key={c} dataKey={c} stroke={SERIES[c]} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: '#fff', fill: SERIES[c] }} connectNulls isAnimationActive={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <ReadinessPanel readiness={readiness} frozen={frozen} runner={runner} />
    </div>
  );
}

const RAG_ICON = { green: '✅', amber: '🟡', red: '🔴', unknown: '·' } as const;

function ReadinessPanel({ readiness, frozen, runner }: { readiness: Readiness; frozen: boolean; runner: RunnerRow }) {
  const d = useData();
  return (
    <div className="rounded-xl border border-dashed border-orange-300 p-3">
      <div className="mb-2 flex items-center justify-between">
        <h4 className="text-sm font-bold">Race readiness <span className="font-normal text-stone-500">(estimate, for fun)</span></h4>
        {frozen && <Pill>Frozen at lock</Pill>}
      </div>
      {readiness.kind === 'cutoff' ? (
        <>
          {readiness.provisional && (
            <p className="mb-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">Provisional: Pen {runner.start_pen} start time isn’t set yet, so this assumes a 4:30am start. That’s optimistic.</p>
          )}
          <p className="mb-2 text-xs text-stone-600">
            Start {fmtTime(readiness.startAt)} · recent walking pace <b>{formatPace(readiness.sustainedPaceSeconds)}</b> ({readiness.basis})
          </p>
          <ul className="space-y-1 text-sm">
            {readiness.rows.map((r) => (
              <li key={r.checkpointId} className="flex justify-between gap-2">
                <span className="truncate">{RAG_ICON[r.status]} {r.name} <span className="text-xs text-stone-500">by {fmtHHMM(r.cutoff)}</span></span>
                <span className="shrink-0 tabular-nums text-stone-700">needs {formatPace(r.neededPaceSeconds)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-stone-500">Longest session so far: {readiness.longestKm} km of 42.2 km.</p>
        </>
      ) : (
        <p className="text-sm">
          {readiness.predictedSeconds ? (
            <>
              Predicted marathon: <b>{formatHMS(readiness.predictedSeconds)}</b>. That would clear{' '}
              <b>{readiness.clearedGateIds.length}</b> of {d.gates.filter((g) => g.runner_id === runner.id).length} gates (shown in blue on the ladder).
              <span className="block text-xs text-stone-500">Riegel formula from {readiness.basis}, plus 5% for heat.</span>
            </>
          ) : (
            <span className="text-stone-600">Needs one session of 10 km or more for a prediction.</span>
          )}
        </p>
      )}
    </div>
  );
}
