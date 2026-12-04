import { useState } from 'react';
import { scorePredictions } from '../domain/predictions';
import { formatHMS, parseHMS } from '../domain/time';
import { isFinal } from '../domain/types';
import { toResult, type RunnerRow } from '../lib/rows';
import { errMsg, supabase } from '../lib/supabase';
import { nameOf, useData, useStore } from '../lib/store';
import { Button, Card, ErrorText, Field, inputCls, Pill } from '../components/ui';

export default function Predictions() {
  const d = useData();
  return (
    <div className="space-y-4">
      <div className="px-1">
        <h1 className="text-2xl font-extrabold">Predictions 🔮</h1>
        <p className="text-sm text-stone-600">Free, bragging rights only. The closest guess earns the <b>Oracle</b> badge. No money, no prizes.</p>
      </div>
      {d.runners.map((r) => <RunnerPrediction key={r.id} runner={r} />)}
    </div>
  );
}

function RunnerPrediction({ runner }: { runner: RunnerRow }) {
  const d = useData();
  const { me, pledgesOpen, reload } = useStore();
  const mine = d.predictions.find((p) => p.runner_id === runner.id && p.participant_id === me?.id);
  const finishCp = d.checkpoints.find((c) => c.is_finish);
  const [cp, setCp] = useState(mine?.checkpoint_id ?? finishCp?.id ?? '');
  const [time, setTime] = useState(mine?.finish_seconds ? formatHMS(mine.finish_seconds) : '');
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);
  const resultRow = d.results.find((x) => x.runner_id === runner.id);
  const final = resultRow && isFinal(resultRow.status);
  const predictsFinish = runner.kind === 'time' || cp === finishCp?.id;

  async function save() {
    setErr('');
    setSaved(false);
    const secs = time ? parseHMS(time) : null;
    if (predictsFinish && !secs) return setErr('Enter a finish time like 6:45:00');
    const row = {
      event_id: d.event.id, runner_id: runner.id, participant_id: me!.id,
      checkpoint_id: runner.kind === 'cutoff' ? cp : null, finish_seconds: predictsFinish ? secs : null,
    };
    const { error } = mine ? await supabase.from('predictions').update(row).eq('id', mine.id) : await supabase.from('predictions').insert(row);
    if (error) return setErr(errMsg(error));
    setSaved(true);
    reload();
  }

  const preds = d.predictions.filter((p) => p.runner_id === runner.id);
  const seqOf = (id: string | null) => d.checkpoints.find((c) => c.id === id)?.seq ?? null;

  return (
    <Card>
      <h2 className="mb-2 text-lg font-bold">{runner.name}</h2>
      {final ? (
        <Leaderboard runner={runner} />
      ) : pledgesOpen ? (
        <div className="space-y-3">
          {runner.kind === 'cutoff' && (
            <Field label="How far will she get?">
              <select className={inputCls} value={cp} onChange={(e) => setCp(e.target.value)}>
                {[...d.checkpoints].reverse().map((c) => (
                  <option key={c.id} value={c.id}>{c.is_finish ? '🏁 Finish' : `Clears ${c.name} (CP${c.seq})`}</option>
                ))}
              </select>
            </Field>
          )}
          {predictsFinish && (
            <Field label="Finish time (h:mm:ss)">
              <input className={inputCls} inputMode="numeric" placeholder={runner.kind === 'cutoff' ? '6:50:00' : '4:30:00'} value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
          )}
          <ErrorText>{err}</ErrorText>
          <Button onClick={save} className="w-full">{mine ? 'Update prediction' : 'Save prediction'}</Button>
          {saved && <p className="text-sm text-green-700">Saved. Good luck, Oracle.</p>}
          <p className="text-xs text-stone-500">{preds.length} {preds.length === 1 ? 'person has' : 'people have'} predicted.</p>
        </div>
      ) : (
        <div className="text-sm">
          {mine ? (
            <p>Your prediction: <b>{runner.kind === 'cutoff' ? (mine.finish_seconds ? `Finish in ${formatHMS(mine.finish_seconds)}` : `Clears CP${seqOf(mine.checkpoint_id)}`) : formatHMS(mine.finish_seconds ?? 0)}</b></p>
          ) : (
            <p className="text-stone-500">Predictions are locked.</p>
          )}
          <p className="mt-1 text-xs text-stone-500">Leaderboard appears when the result is final.</p>
        </div>
      )}
    </Card>
  );
}

function Leaderboard({ runner }: { runner: RunnerRow }) {
  const d = useData();
  const result = toResult(d.results.find((x) => x.runner_id === runner.id)!);
  const finishSeq = Math.max(0, ...d.checkpoints.map((c) => c.seq));
  const scored = scorePredictions(
    runner.kind,
    d.predictions.filter((p) => p.runner_id === runner.id).map((p) => ({
      participantId: p.participant_id, checkpointSeq: d.checkpoints.find((c) => c.id === p.checkpoint_id)?.seq ?? null, finishSeconds: p.finish_seconds,
    })),
    result,
    finishSeq,
  );
  if (!scored.length) return <p className="text-sm text-stone-500">No predictions were made.</p>;
  return (
    <ol className="space-y-1 text-sm">
      {scored.map((s, i) => (
        <li key={s.participantId} className="flex items-center justify-between rounded-lg px-2 py-1 odd:bg-orange-50/50">
          <span>{i + 1}. {nameOf(d, s.participantId)} {s.oracle && <Pill tone="amber">🔮 Oracle</Pill>}</span>
          <span className="tabular-nums text-stone-600">
            {s.finishSeconds ? formatHMS(s.finishSeconds) : s.checkpointSeq ? `CP${s.checkpointSeq}` : '—'}
          </span>
        </li>
      ))}
    </ol>
  );
}
