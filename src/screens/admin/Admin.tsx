import { useState } from 'react';
import { errMsg, supabase } from '../../lib/supabase';
import { useData, useStore } from '../../lib/store';
import { Button, Card, ErrorText, Field, inputCls } from '../../components/ui';
import { EventSetup } from './EventSetup';
import { RunnerSetup } from './RunnerSetup';
import { CheckpointEditor } from './CheckpointEditor';
import { GateEditor } from './GateEditor';
import { LockPanel } from './LockPanel';
import { ResultsConsole } from './ResultsConsole';
import { FinalisePanel } from './FinalisePanel';
import { AuditLog } from './AuditLog';

export default function Admin() {
  const { me } = useStore();
  return me?.is_admin ? <AdminPanel /> : <ClaimAdmin />;
}

function AdminPanel() {
  const d = useData();
  const [tab, setTab] = useAdminTab();
  const tabs = [
    ['race', 'Race day'],
    ['setup', 'Setup'],
    ['ladders', 'Ladders'],
    ['wrap', 'Finalise'],
  ] as const;
  return (
    <div className="space-y-4">
      <h1 className="px-1 text-2xl font-extrabold">Admin</h1>
      <div className="grid grid-cols-4 rounded-xl bg-orange-100 p-1 text-sm font-semibold">
        {tabs.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-lg py-2 ${tab === k ? 'bg-white text-red-700 shadow' : 'text-stone-700'}`}>{l}</button>
        ))}
      </div>
      {tab === 'race' && (<><LockPanel /><ResultsConsole /><AuditLog /></>)}
      {tab === 'setup' && (<><EventSetup /><RunnerSetup /></>)}
      {tab === 'ladders' && (<><CheckpointEditor />{d.runners.filter((r) => r.kind === 'time').map((r) => <GateEditor key={r.id} runnerId={r.id} />)}</>)}
      {tab === 'wrap' && <FinalisePanel />}
    </div>
  );
}

function useAdminTab() {
  const [tab, setTabState] = useState<'race' | 'setup' | 'ladders' | 'wrap'>(() => (sessionStorage.getItem('jiayou-admin-tab') as 'race') ?? 'race');
  const setTab = (t: typeof tab) => { setTabState(t); sessionStorage.setItem('jiayou-admin-tab', t); };
  return [tab, setTab] as const;
}

function ClaimAdmin() {
  const d = useData();
  const { reload } = useStore();
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const { error } = await supabase.rpc('claim_admin', { p_event: d.event.id, p_passphrase: pass });
    setBusy(false);
    if (error) return setErr(errMsg(error));
    reload();
  }
  return (
    <Card>
      <h1 className="mb-2 text-xl font-bold">Organiser access</h1>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Admin passphrase"><input type="password" className={inputCls} value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
        <ErrorText>{err}</ErrorText>
        <Button disabled={busy || !pass}>Unlock admin</Button>
      </form>
    </Card>
  );
}
