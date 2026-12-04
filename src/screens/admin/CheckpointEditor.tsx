import { useState } from 'react';
import type { CheckpointRow } from '../../lib/rows';
import { errMsg, supabase } from '../../lib/supabase';
import { useData, useStore } from '../../lib/store';
import { Button, Card, ErrorText, inputCls } from '../../components/ui';

export function CheckpointEditor() {
  const d = useData();
  return (
    <Card>
      <h2 className="mb-1 text-lg font-bold">Checkpoints</h2>
      <p className="mb-3 text-xs text-stone-500">Nominal cut-offs are display-only (the race may shift them). Clearances come only from the results console.</p>
      <div className="space-y-2">{d.checkpoints.map((c) => <CpRow key={c.id} c={c} />)}</div>
    </Card>
  );
}

function CpRow({ c }: { c: CheckpointRow }) {
  const { reload } = useStore();
  const [name, setName] = useState(c.name);
  const [km, setKm] = useState(String(c.km));
  const [cut, setCut] = useState(c.nominal_cutoff?.slice(0, 5) ?? '');
  const [err, setErr] = useState('');
  const dirty = name !== c.name || Number(km) !== Number(c.km) || cut !== (c.nominal_cutoff?.slice(0, 5) ?? '');
  async function save() {
    const { error } = await supabase.from('checkpoints').update({ name, km: Number(km), nominal_cutoff: cut || null }).eq('id', c.id);
    if (error) return setErr(errMsg(error));
    reload();
  }
  return (
    <div>
      <div className="flex items-center gap-2">
        <span className="w-6 text-sm font-bold text-stone-500">{c.seq}</span>
        <input className={`${inputCls} !py-1.5`} value={name} onChange={(e) => setName(e.target.value)} />
        <input className={`${inputCls} !w-20 !py-1.5`} value={km} onChange={(e) => setKm(e.target.value)} inputMode="decimal" />
        <input type="time" className={`${inputCls} !w-28 !py-1.5`} value={cut} onChange={(e) => setCut(e.target.value)} disabled={c.is_finish} />
        {dirty && <Button className="!px-2 !py-1.5 text-sm" onClick={save}>Save</Button>}
      </div>
      <ErrorText>{err}</ErrorText>
    </div>
  );
}
