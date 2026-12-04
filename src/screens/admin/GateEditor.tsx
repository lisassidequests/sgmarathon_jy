import { useState } from 'react';
import { defaultLadder, generateAroundPb, generateFromHalf, sortGatesEasiestFirst, type GateDraft } from '../../domain/gates';
import { formatHMS, parseHMS } from '../../domain/time';
import type { TimeGateRow } from '../../lib/rows';
import { errMsg, supabase } from '../../lib/supabase';
import { useData, useStore } from '../../lib/store';
import { Button, Card, ErrorText, inputCls } from '../../components/ui';

export function GateEditor({ runnerId }: { runnerId: string }) {
  const d = useData();
  const { reload, pledgesOpen } = useStore();
  const runner = d.runners.find((r) => r.id === runnerId)!;
  const gates = sortGatesEasiestFirst(d.gates.filter((g) => g.runner_id === runnerId).map((g) => ({ ...g, isFinishGate: g.is_finish_gate, targetSeconds: g.target_seconds }))).reverse();
  const pledgedOn = (gid: string) => d.pledges.some((p) => p.time_gate_id === gid);
  const [err, setErr] = useState('');
  const [label, setLabel] = useState('');
  const [target, setTarget] = useState('');

  async function replaceWith(drafts: GateDraft[], why: string) {
    setErr('');
    if (gates.some((g) => pledgedOn(g.id))) return setErr('Some gates already have pledges, so the ladder can’t be regenerated. Edit or add gates individually instead.');
    if (!confirm(`Replace ${runner.name}’s ladder (${why})?`)) return;
    const { error: e1 } = await supabase.from('time_gates').delete().eq('runner_id', runnerId);
    if (e1) return setErr(errMsg(e1));
    const { error: e2 } = await supabase.from('time_gates').insert(drafts.map((g, i) => ({
      event_id: d.event.id, runner_id: runnerId, seq: i + 1, label: g.label, target_seconds: g.targetSeconds, is_finish_gate: g.isFinishGate, is_pb_gate: g.isPbGate,
    })));
    if (e2) return setErr(errMsg(e2));
    reload();
  }

  async function add() {
    setErr('');
    const secs = parseHMS(target);
    if (!label || !secs) return setErr('Give a label and a target like 4:29:59');
    const { error } = await supabase.from('time_gates').insert({ event_id: d.event.id, runner_id: runnerId, seq: gates.length + 1, label, target_seconds: secs });
    if (error) return setErr(errMsg(error));
    setLabel(''); setTarget('');
    reload();
  }

  return (
    <Card>
      <h2 className="mb-1 text-lg font-bold">{runner.name}’s time gates</h2>
      <p className="mb-3 text-xs text-stone-500">Cleared when official chip time ≤ target. Fastest shown first. {pledgesOpen ? 'Locks when pledges lock.' : 'Locked.'}</p>
      <ul className="mb-3 space-y-2">
        {gates.map((g) => <GateRow key={g.id} g={g} locked={!pledgesOpen} hasPledges={pledgedOn(g.id)} />)}
      </ul>
      {pledgesOpen && (
        <>
          <div className="mb-3 flex gap-2">
            <input className={`${inputCls} !py-1.5`} placeholder="Label, e.g. Sub-4:20" value={label} onChange={(e) => setLabel(e.target.value)} />
            <input className={`${inputCls} !w-28 !py-1.5`} placeholder="4:19:59" value={target} onChange={(e) => setTarget(e.target.value)} />
            <Button className="!px-3 !py-1.5 text-sm" onClick={add}>Add</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" className="text-sm" onClick={() => replaceWith(defaultLadder(), 'default first-marathon ladder')}>Reset to defaults</Button>
            <Button variant="secondary" className="text-sm" disabled={!runner.half_seconds} onClick={() => replaceWith(generateFromHalf(runner.half_seconds!), `from half ${formatHMS(runner.half_seconds!)} × 2.2`)}>
              Generate from half{runner.half_seconds ? ` (${formatHMS(runner.half_seconds)})` : ''}
            </Button>
            <Button variant="secondary" className="text-sm" disabled={!runner.pb_seconds} onClick={() => replaceWith(generateAroundPb(runner.pb_seconds!), `around PB ${formatHMS(runner.pb_seconds!)}`)}>
              Generate around PB
            </Button>
          </div>
          {(!runner.half_seconds || !runner.pb_seconds) && <p className="mt-1 text-xs text-stone-500">Enter a half time / PB in Setup to enable those buttons.</p>}
        </>
      )}
      <ErrorText>{err}</ErrorText>
    </Card>
  );
}

function GateRow({ g, locked, hasPledges }: { g: TimeGateRow; locked: boolean; hasPledges: boolean }) {
  const { reload } = useStore();
  const [label, setLabel] = useState(g.label);
  const [target, setTarget] = useState(g.target_seconds ? formatHMS(g.target_seconds) : '');
  const [err, setErr] = useState('');
  const dirty = label !== g.label || (!g.is_finish_gate && parseHMS(target) !== g.target_seconds);
  async function save() {
    if (hasPledges && parseHMS(target) !== g.target_seconds && !confirm('People have pledged on this gate. Change its target anyway?')) return;
    const { error } = await supabase.from('time_gates').update({ label, target_seconds: g.is_finish_gate ? null : parseHMS(target) }).eq('id', g.id);
    if (error) return setErr(errMsg(error));
    reload();
  }
  async function del() {
    if (!confirm(`Delete ${g.label}?`)) return;
    const { error } = await supabase.from('time_gates').delete().eq('id', g.id);
    if (error) return setErr(/foreign key|violates/i.test(error.message) ? 'People have pledged on this gate, so it can’t be deleted.' : errMsg(error));
    reload();
  }
  return (
    <li>
      <div className="flex items-center gap-2">
        <input className={`${inputCls} !py-1.5`} value={label} onChange={(e) => setLabel(e.target.value)} disabled={locked} />
        <input className={`${inputCls} !w-28 !py-1.5`} value={g.is_finish_gate ? 'any finish' : target} onChange={(e) => setTarget(e.target.value)} disabled={locked || g.is_finish_gate} />
        {!locked && dirty && <Button className="!px-2 !py-1.5 text-sm" onClick={save}>Save</Button>}
        {!locked && !g.is_finish_gate && <button className="text-stone-400" onClick={del} aria-label="Delete">✕</button>}
      </div>
      <ErrorText>{err}</ErrorText>
    </li>
  );
}
