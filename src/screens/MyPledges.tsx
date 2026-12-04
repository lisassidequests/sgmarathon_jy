import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatSGD } from '../domain/money';
import { pledgeOutcome } from '../domain/settlement';
import { toPledge, type PledgeRow } from '../lib/rows';
import { rungsFor, rungIdOf } from '../lib/rungs';
import { errMsg, supabase } from '../lib/supabase';
import { settlementInput, useData, useStore } from '../lib/store';
import { AmountStepper, Button, Card, ErrorText, Pill } from '../components/ui';

export default function MyPledges() {
  const d = useData();
  const { me, pledgesOpen } = useStore();
  const input = settlementInput(d);
  const mine = d.pledges.filter((p) => p.participant_id === me?.id);

  return (
    <div className="space-y-4">
      <h1 className="px-1 text-2xl font-extrabold">My pledges</h1>
      {!pledgesOpen && <p className="px-1 text-sm text-stone-600">🔒 Pledges are locked; this list is read-only now.</p>}
      {d.runners.map((r) => {
        const ps = mine.filter((p) => p.runner_id === r.id);
        const total = ps.reduce((s, p) => s + p.amount, 0);
        const rungs = rungsFor(d, r.id);
        return (
          <Card key={r.id}>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-lg font-bold">{r.name}</h2>
              <span className="text-sm font-semibold text-stone-600">{formatSGD(total)} of {formatSGD(d.event.pledge_cap_cents)}</span>
            </div>
            {ps.length === 0 ? (
              <p className="text-sm text-stone-500">
                Nothing yet. {pledgesOpen && <Link className="text-red-700 underline" to={`/runner/${r.id}`}>Pledge to {r.name} →</Link>}
              </p>
            ) : (
              <ul className="divide-y divide-orange-50">
                {[...ps].sort((a, b) => rungs.findIndex((x) => x.id === rungIdOf(a)) - rungs.findIndex((x) => x.id === rungIdOf(b))).map((p) => (
                  <PledgeLine key={p.id} p={p} label={p.kind === 'jiayou' ? 'Jiayou boost' : rungs.find((x) => x.id === rungIdOf(p))?.label ?? '?'}
                    room={d.event.pledge_cap_cents - total + p.amount} editable={pledgesOpen && p.kind !== 'jiayou'}
                    outcome={pledgeOutcome(toPledge(p), input)} runnerName={r.name} charity={d.event.charity_name} />
                ))}
              </ul>
            )}
          </Card>
        );
      })}
    </div>
  );
}

function PledgeLine({ p, label, room, editable, outcome, runnerName, charity }: {
  p: PledgeRow; label: string; room: number; editable: boolean; runnerName: string; charity: string;
  outcome: ReturnType<typeof pledgeOutcome>;
}) {
  const { reload } = useStore();
  const [editing, setEditing] = useState(false);
  const [amt, setAmt] = useState(p.amount);
  const [err, setErr] = useState('');

  async function save() {
    setErr('');
    const { error } = await supabase.from('pledges').update({ amount: amt }).eq('id', p.id);
    if (error) return setErr(errMsg(error));
    setEditing(false);
    reload();
  }
  async function del() {
    if (!confirm(`Remove your ${formatSGD(p.amount)} pledge on ${label}?`)) return;
    const { error } = await supabase.from('pledges').delete().eq('id', p.id);
    if (error) return setErr(errMsg(error));
    reload();
  }

  const badge =
    outcome.outcome === 'cleared' ? <Pill tone="green">Unlocked → {runnerName}</Pill>
    : outcome.outcome === 'unreleased' ? <Pill tone="blue">Goes to {charity}</Pill>
    : outcome.outcome === 'refunded' ? <Pill>Back to you</Pill>
    : null;

  return (
    <li className="py-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="font-semibold">{label}</div>
          {badge}
        </div>
        {editing ? (
          <AmountStepper value={amt} onChange={setAmt} max={room} />
        ) : (
          <div className="text-lg font-bold tabular-nums">{formatSGD(p.amount)}</div>
        )}
      </div>
      {editable && (
        <div className="mt-1 flex gap-2">
          {editing ? (
            <>
              <Button className="!px-3 !py-1 text-sm" onClick={save}>Save</Button>
              <Button variant="ghost" className="!px-3 !py-1 text-sm" onClick={() => { setEditing(false); setAmt(p.amount); }}>Cancel</Button>
            </>
          ) : (
            <>
              <Button variant="ghost" className="!px-2 !py-1 text-sm" onClick={() => setEditing(true)}>Edit</Button>
              <Button variant="ghost" className="!px-2 !py-1 text-sm text-red-700" onClick={del}>Remove</Button>
            </>
          )}
        </div>
      )}
      <ErrorText>{err}</ErrorText>
    </li>
  );
}
