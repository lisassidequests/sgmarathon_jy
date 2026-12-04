import { useMemo, useState } from 'react';
import { spreadFaithLine } from '../domain/faithLine';
import { formatSGD } from '../domain/money';
import { errMsg, supabase } from '../lib/supabase';
import type { Rung } from '../lib/rungs';
import { useData, useStore } from '../lib/store';
import { AmountStepper, Button, ErrorText } from './ui';

export function PledgeComposer({ runnerId, rungs, selectedId, onSelect }: {
  runnerId: string; rungs: Rung[]; selectedId: string | null; onSelect: (id: string | null) => void;
}) {
  const d = useData();
  const { me, reload } = useStore();
  const runner = d.runners.find((r) => r.id === runnerId)!;
  const cap = d.event.pledge_cap_cents;
  const mine = d.pledges.filter((p) => p.runner_id === runnerId && p.participant_id === me?.id);
  const used = mine.reduce((s, p) => s + p.amount, 0);
  const left = cap - used;

  const [mode, setMode] = useState<'single' | 'faith'>('single');
  const [amount, setAmount] = useState(100);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  const amt = Math.min(amount, Math.max(left, 50));
  const target = rungs.find((r) => r.id === selectedId) ?? null;
  const targetIdx = target ? rungs.indexOf(target) : -1;

  const faith = useMemo(() => {
    if (mode !== 'faith' || targetIdx < 0) return [];
    return spreadFaithLine(amt, rungs.slice(0, targetIdx + 1).map((r) => r.id));
  }, [mode, targetIdx, amt, rungs]);

  const rungWord = runner.kind === 'cutoff' ? 'checkpoint' : 'gate';

  async function submit() {
    if (!me || !target) return;
    setErr('');
    setOk('');
    setBusy(true);
    try {
      const kind = runner.kind === 'cutoff' ? 'milestone' : 'time_gate';
      const field = target.field;
      const items = mode === 'single' ? [{ rungId: target.id, amountCents: amt }] : faith;
      const rows = items.map((i) => ({ event_id: d.event.id, runner_id: runnerId, participant_id: me.id, kind, amount: i.amountCents, [field]: i.rungId }));
      const { error } = await supabase.from('pledges').insert(rows);
      if (error) throw error;
      setOk(mode === 'single' ? `Pledged ${formatSGD(amt)} on ${target.label}. Jiayou!` : `Spread ${formatSGD(amt)} up to ${target.label}. Jiayou!`);
      onSelect(null);
      await reload();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  if (left < 50) {
    return <p className="rounded-xl bg-green-50 p-3 text-sm text-green-800">You’ve pledged the full {formatSGD(cap)} to {runner.name}. Edit or move pledges in <b>My pledges</b>.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="grid grid-cols-2 rounded-xl bg-orange-50 p-1 text-sm font-semibold">
          {(['single', 'faith'] as const).map((m) => (
            <button key={m} onClick={() => setMode(m)} className={`rounded-lg px-3 py-1.5 ${mode === m ? 'bg-white text-red-700 shadow' : 'text-stone-600'}`}>
              {m === 'single' ? `One ${rungWord}` : 'Faith line'}
            </button>
          ))}
        </div>
        <span className="text-sm font-semibold text-stone-600">{formatSGD(left)} of {formatSGD(cap)} left</span>
      </div>
      <p className="text-sm text-stone-600">
        {mode === 'single'
          ? `Tap a ${rungWord} on the ladder, pick an amount. If ${runner.name} clears it, they keep it; if not, it goes to ${runner.unreleased_destination === 'charity' ? d.event.charity_name : 'back to you'}.`
          : `Tap the furthest ${rungWord} you believe in. We spread your amount in 50c units over every ${rungWord} up to it, with more on the harder ones.`}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-orange-50/60 p-3">
        <div className="text-sm">
          <div className="text-stone-500">{mode === 'single' ? 'On' : 'Up to'}</div>
          <div className="font-bold">{target ? target.label : `— pick a ${rungWord} —`}</div>
        </div>
        <AmountStepper value={amt} onChange={setAmount} max={left} />
      </div>
      {mode === 'faith' && faith.length > 0 && (
        <ul className="flex flex-wrap gap-1.5 text-xs">
          {faith.map((f) => (
            <li key={f.rungId} className="rounded-full bg-white px-2 py-1 ring-1 ring-orange-200">
              {rungs.find((r) => r.id === f.rungId)?.label}: <b>{formatSGD(f.amountCents)}</b>
            </li>
          ))}
        </ul>
      )}
      <ErrorText>{err}</ErrorText>
      {ok && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{ok}</p>}
      <Button className="w-full" disabled={!target || busy} onClick={submit}>
        {busy ? 'Pledging…' : target ? `Pledge ${formatSGD(amt)}` : `Pick a ${rungWord}`}
      </Button>
    </div>
  );
}
