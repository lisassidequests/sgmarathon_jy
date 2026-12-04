import { useState } from 'react';
import { formatHMS, parseHMS } from '../../domain/time';
import { isoToSgtLocal, sgtLocalToIso } from '../../lib/csv';
import type { RunnerRow } from '../../lib/rows';
import { errMsg, supabase } from '../../lib/supabase';
import { useData, useStore } from '../../lib/store';
import { Button, Card, ErrorText, Field, inputCls, Pill } from '../../components/ui';

export function RunnerSetup() {
  const d = useData();
  return <>{d.runners.map((r) => <RunnerCard key={r.id} r={r} />)}</>;
}

function RunnerCard({ r }: { r: RunnerRow }) {
  const d = useData();
  const { reload } = useStore();
  const linked = d.participants.find((p) => p.runner_id === r.id);
  const [pid, setPid] = useState(linked?.id ?? '');
  const [half, setHalf] = useState(r.half_seconds ? formatHMS(r.half_seconds) : '');
  const [pb, setPb] = useState(r.pb_seconds ? formatHMS(r.pb_seconds) : '');
  const [pen, setPen] = useState(r.start_pen);
  const [bib, setBib] = useState(r.bib ?? '');
  const [start, setStart] = useState(r.expected_start_at ? isoToSgtLocal(r.expected_start_at) : '');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  async function save() {
    setErr(''); setMsg('');
    const { error } = await supabase.from('runners').update({
      half_seconds: half ? parseHMS(half) : null, pb_seconds: pb ? parseHMS(pb) : null, start_pen: pen || 'F', bib: bib || null,
    }).eq('id', r.id);
    if (error) return setErr(errMsg(error));
    const startIso = start ? sgtLocalToIso(start) : null;
    if (startIso !== (r.expected_start_at ? new Date(r.expected_start_at).toISOString() : null)) {
      const { error: e3 } = await supabase.rpc('admin_set_runner_start', { p_runner: r.id, p_expected_start_at: startIso });
      if (e3) return setErr(errMsg(e3));
    }
    if (pid !== (linked?.id ?? '')) {
      if (linked) {
        const { error: e1 } = await supabase.from('participants').update({ runner_id: null }).eq('id', linked.id);
        if (e1) return setErr(errMsg(e1));
      }
      if (pid) {
        const { error: e2 } = await supabase.from('participants').update({ runner_id: r.id }).eq('id', pid);
        if (e2) return setErr(errMsg(e2));
      }
    }
    setMsg('Saved.');
    reload();
  }

  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-bold">{r.name} <span className="text-sm font-normal text-stone-500">({r.kind === 'cutoff' ? 'cut-off ladder' : 'time gates'})</span></h2>
        {r.consent_at ? <Pill tone="green">Consented</Pill> : <Pill tone="amber">Pending consent</Pill>}
      </div>
      <div className="space-y-3">
        <Field label="Linked participant" hint="Once linked, they see consent + settings on their page and can log training.">
          <select className={inputCls} value={pid} onChange={(e) => setPid(e.target.value)}>
            <option value="">— not linked —</option>
            {d.participants.filter((p) => !p.runner_id || p.runner_id === r.id).map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Last half time"><input className={inputCls} placeholder="2:00:00" value={half} onChange={(e) => setHalf(e.target.value)} /></Field>
          <Field label="Full PB (if any)"><input className={inputCls} placeholder="—" value={pb} onChange={(e) => setPb(e.target.value)} /></Field>
          <Field label="Start pen"><input className={inputCls} value={pen} onChange={(e) => setPen(e.target.value.toUpperCase())} /></Field>
          <Field label="Bib"><input className={inputCls} value={bib} onChange={(e) => setBib(e.target.value)} /></Field>
        </div>
        <Field label="Actual start-mat time override (SGT)" hint="Race day: overrides the pen time for readiness/projections.">
          <input type="datetime-local" className={inputCls} value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <p className="text-xs text-stone-500">Self-stake {r.self_stake_amount ? `$${(r.self_stake_amount / 100).toFixed(2)}` : 'none'} · unreleased → {r.unreleased_destination} (set by the runner)</p>
        <ErrorText>{err}</ErrorText>
        {msg && <p className="text-sm text-green-700">{msg}</p>}
        <Button onClick={save} className="w-full">Save {r.name}</Button>
      </div>
    </Card>
  );
}
