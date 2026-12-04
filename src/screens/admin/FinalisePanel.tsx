import { useState } from 'react';
import { computeSettlement } from '../../domain/settlement';
import { formatHMS } from '../../domain/time';
import { downloadCSV } from '../../lib/csv';
import { rungsFor, rungIdOf } from '../../lib/rungs';
import { errMsg, supabase } from '../../lib/supabase';
import { nameOf, settlementInput, useData, useStore } from '../../lib/store';
import { Button, Card, ErrorText } from '../../components/ui';

export function FinalisePanel() {
  const d = useData();
  const { reload } = useStore();
  const [err, setErr] = useState('');
  const finalised = d.event.status === 'finalised';
  const pending = d.results.filter((r) => r.status === 'pending' || r.status === 'running');

  async function finalise() {
    setErr('');
    try { computeSettlement(settlementInput(d)); } catch (e) { return setErr((e as Error).message); }
    if (!confirm('Finalise results? Everyone will see the settlement.')) return;
    const { error } = await supabase.rpc('admin_finalise', { p_event: d.event.id });
    if (error) return setErr(errMsg(error));
    reload();
  }
  async function unfinalise() {
    if (!confirm('Unfinalise? Settlement will be hidden until you finalise again.')) return;
    const { error } = await supabase.rpc('admin_unfinalise', { p_event: d.event.id });
    if (error) return setErr(errMsg(error));
    reload();
  }

  const runnerName = (id: string) => d.runners.find((r) => r.id === id)?.name ?? '';
  function exportPledges() {
    const label = (p: (typeof d.pledges)[number]) => rungsFor(d, p.runner_id).find((r) => r.id === rungIdOf(p))?.label ?? p.kind;
    downloadCSV('pledges.csv', [
      ['pledger', 'runner', 'kind', 'rung', 'amount_sgd', 'created_at'],
      ...d.pledges.map((p) => [nameOf(d, p.participant_id), runnerName(p.runner_id), p.kind, label(p), (p.amount / 100).toFixed(2), p.created_at]),
    ]);
  }
  function exportSettlement() {
    let lines;
    try { lines = computeSettlement(settlementInput(d)); } catch (e) { return setErr((e as Error).message); }
    downloadCSV('settlement.csv', [
      ['from', 'runner', 'source', 'destination', 'amount_sgd'],
      ...lines.map((l) => [l.participantId ? nameOf(d, l.participantId) : runnerName(l.runnerId), runnerName(l.runnerId), l.source, l.destination === 'charity' ? d.event.charity_name : l.destination, (l.amountCents / 100).toFixed(2)]),
    ]);
  }

  return (
    <Card>
      <h2 className="mb-2 text-lg font-bold">Finalise settlement</h2>
      <ul className="mb-3 text-sm">
        {d.runners.map((r) => {
          const res = d.results.find((x) => x.runner_id === r.id)!;
          return <li key={r.id}>{r.name}: <b>{res.status}</b>{res.finish_seconds ? ` · ${formatHMS(res.finish_seconds)}` : ''}{r.kind === 'cutoff' ? ` · last CP ${res.last_cleared_seq}` : ''}</li>;
        })}
      </ul>
      {pending.length > 0 && <p className="mb-2 text-sm text-amber-800">Every runner needs a final status (finished / cut / DNS / medical / cancelled) first.</p>}
      <div className="flex flex-wrap gap-2">
        {finalised ? <Button variant="danger" onClick={unfinalise}>Unfinalise</Button> : <Button onClick={finalise} disabled={pending.length > 0}>Finalise</Button>}
        <Button variant="secondary" onClick={exportPledges}>Export pledges CSV</Button>
        <Button variant="secondary" onClick={exportSettlement} disabled={pending.length > 0}>Export settlement CSV</Button>
      </div>
      <ErrorText>{err}</ErrorText>
    </Card>
  );
}
