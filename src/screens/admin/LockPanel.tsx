import { useState } from 'react';
import { fmtDateTime } from '../../lib/format';
import { computeReadiness } from '../../lib/readiness';
import { errMsg, supabase } from '../../lib/supabase';
import { useData, useStore } from '../../lib/store';
import { Button, Card, ErrorText } from '../../components/ui';

export function LockPanel() {
  const d = useData();
  const { pledgesOpen, reload } = useStore();
  const [err, setErr] = useState('');
  const [token, setToken] = useState('');

  async function lock() {
    if (!confirm('Lock all pledges now? Readiness will be frozen as it is.')) return;
    setErr('');
    const snap = Object.fromEntries(d.runners.map((r) => [r.id, computeReadiness(d, r)]));
    const { error } = await supabase.rpc('admin_lock_pledges', { p_event: d.event.id, p_readiness: snap });
    if (error) return setErr(errMsg(error));
    reload();
  }
  async function unlock() {
    if (!confirm('Re-open pledges? (Only works before flag-off.)')) return;
    const { error } = await supabase.rpc('admin_unlock_pledges', { p_event: d.event.id });
    if (error) return setErr(errMsg(error));
    reload();
  }
  async function mintToken() {
    const label = prompt('Label for this token (e.g. "race-day agent")', 'race-day agent');
    if (!label) return;
    const { data, error } = await supabase.rpc('admin_create_token', { p_event: d.event.id, p_label: label });
    if (error) return setErr(errMsg(error));
    setToken(data as string);
  }
  async function revoke() {
    if (!confirm('Revoke all admin API tokens?')) return;
    const { error } = await supabase.rpc('admin_revoke_tokens', { p_event: d.event.id });
    if (error) return setErr(errMsg(error));
    setToken('');
  }

  return (
    <Card>
      <h2 className="mb-2 text-lg font-bold">Pledge lock</h2>
      <p className="mb-3 text-sm">
        {pledgesOpen ? <>Open. Auto-locks at <b>{fmtDateTime(d.event.flag_off_at)}</b>.</> : <>🔒 Locked{d.event.pledges_locked_at ? ` at ${fmtDateTime(d.event.pledges_locked_at)}` : ' (flag-off passed)'}.</>}
      </p>
      <div className="flex flex-wrap gap-2">
        {pledgesOpen ? <Button onClick={lock}>Lock pledges now</Button> : d.event.status !== 'finalised' && <Button variant="secondary" onClick={unlock}>Re-open</Button>}
        <Button variant="secondary" onClick={mintToken}>New admin API token</Button>
        <Button variant="ghost" onClick={revoke}>Revoke tokens</Button>
      </div>
      {token && (
        <div className="mt-3 rounded-xl bg-amber-50 p-3 text-xs">
          <p className="mb-1 font-semibold">Copy this now. It won’t be shown again:</p>
          <code className="block break-all rounded bg-white p-2">{token}</code>
          <p className="mt-1">Pass it as <code>p_admin_token</code> to the results RPCs (see docs/admin-rpc.md).</p>
        </div>
      )}
      <ErrorText>{err}</ErrorText>
    </Card>
  );
}
