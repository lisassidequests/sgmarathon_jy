import { useState } from 'react';
import { formatHMS, parseHMS } from '../../domain/time';
import type { ResultStatus } from '../../domain/types';
import { fmtTime } from '../../lib/format';
import type { RunnerRow } from '../../lib/rows';
import { STATUS_LABEL, STATUS_TONE } from '../../lib/status';
import { errMsg, supabase } from '../../lib/supabase';
import { useData, useStore } from '../../lib/store';
import { Button, Card, ErrorText, inputCls, Pill } from '../../components/ui';

export function ResultsConsole() {
  const d = useData();
  return <>{d.runners.map((r) => <RunnerResults key={r.id} runner={r} />)}</>;
}

const STATUSES: ResultStatus[] = ['pending', 'running', 'finished', 'cut', 'dns', 'medical', 'cancelled'];

function RunnerResults({ runner }: { runner: RunnerRow }) {
  const d = useData();
  const { reload } = useStore();
  const res = d.results.find((r) => r.runner_id === runner.id)!;
  const [finish, setFinish] = useState(res.finish_seconds ? formatHMS(res.finish_seconds) : '');
  const [status, setStatus] = useState<ResultStatus>(res.status);
  const [splitLabel, setSplitLabel] = useState('');
  const [splitKm, setSplitKm] = useState('');
  const [splitTime, setSplitTime] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = d.event.status === 'finalised';

  const call = async (fn: string, args: Record<string, unknown>, confirmMsg?: string) => {
    if (confirmMsg && !confirm(confirmMsg)) return;
    setErr('');
    setBusy(true);
    const { error } = await supabase.rpc(fn, args);
    setBusy(false);
    if (error) return setErr(errMsg(error));
    reload();
  };

  const splits = d.splits.filter((s) => s.runner_id === runner.id);

  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-bold">{runner.name}</h2>
        <Pill tone={STATUS_TONE[res.status]}>{STATUS_LABEL[res.status]}{res.finish_seconds ? ` · ${formatHMS(res.finish_seconds)}` : ''}</Pill>
      </div>
      {locked && <p className="mb-2 text-sm text-amber-800">Event is finalised; unfinalise to change results.</p>}

      {runner.kind === 'cutoff' && (
        <div className="mb-4 space-y-1.5">
          {d.checkpoints.filter((c) => !c.is_finish).map((c) => {
            const cleared = res.status === 'finished' || c.seq <= res.last_cleared_seq;
            return (
              <div key={c.id} className="flex items-center justify-between gap-2 rounded-xl bg-stone-50 p-2">
                <span className="text-sm"><b>CP{c.seq}</b> {c.name}</span>
                {cleared ? (
                  <button className="text-xs text-stone-500 underline" disabled={locked || busy}
                    onClick={() => call('admin_set_last_cleared', { p_runner: runner.id, p_seq: c.seq - 1 }, `Undo CP${c.seq} for ${runner.name}?`)}>✓ cleared · undo</button>
                ) : (
                  <Button className="!px-3 !py-1.5 text-sm" disabled={locked || busy}
                    onClick={() => call('admin_mark_cleared', { p_runner: runner.id, p_seq: c.seq }, `Mark ${runner.name} cleared ${c.name}?`)}>Cleared</Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="mb-3 flex gap-2">
        <input className={inputCls} placeholder="Official chip time h:mm:ss" value={finish} onChange={(e) => setFinish(e.target.value)} disabled={locked} />
        <Button disabled={locked || busy || !parseHMS(finish)}
          onClick={() => call('admin_set_finish', { p_runner: runner.id, p_finish_seconds: parseHMS(finish) }, `${runner.name} finished in ${finish}?`)}>Finished</Button>
      </div>

      <div className="mb-3 flex gap-2">
        <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as ResultStatus)} disabled={locked}>
          {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]} ({s})</option>)}
        </select>
        <Button variant="secondary" disabled={locked || busy || status === res.status}
          onClick={() => call('admin_set_status', { p_runner: runner.id, p_status: status }, `Set ${runner.name} to “${STATUS_LABEL[status]}”?${status === 'medical' ? ' Uncleared pledges will be refunded.' : ''}`)}>Set status</Button>
      </div>
      <p className="mb-3 text-xs text-stone-500">Medical = admin-confirmed medical withdrawal (refunds uncleared pledges). Cut = cut off / DNF (keeps cleared CPs).</p>

      <details>
        <summary className="cursor-pointer text-sm font-semibold">Splits ({splits.length})</summary>
        <ul className="my-2 text-sm">
          {splits.map((s) => <li key={s.id}>{s.label} · {s.km ? `${s.km} km · ` : ''}{s.elapsed_seconds ? formatHMS(s.elapsed_seconds) : ''} <span className="text-xs text-stone-400">{fmtTime(s.recorded_at)}</span></li>)}
        </ul>
        <div className="flex gap-2">
          <input className={`${inputCls} !py-1.5`} placeholder="Label (e.g. 10K)" value={splitLabel} onChange={(e) => setSplitLabel(e.target.value)} />
          <input className={`${inputCls} !w-20 !py-1.5`} placeholder="km" value={splitKm} onChange={(e) => setSplitKm(e.target.value)} />
          <input className={`${inputCls} !w-28 !py-1.5`} placeholder="1:05:00" value={splitTime} onChange={(e) => setSplitTime(e.target.value)} />
          <Button className="!px-3 !py-1.5 text-sm" disabled={!splitLabel || busy}
            onClick={async () => { await call('admin_add_split', { p_runner: runner.id, p_label: splitLabel, p_km: splitKm ? Number(splitKm) : null, p_elapsed_seconds: parseHMS(splitTime) }); setSplitLabel(''); setSplitKm(''); setSplitTime(''); }}>Add</Button>
        </div>
      </details>
      <ErrorText>{err}</ErrorText>
    </Card>
  );
}
