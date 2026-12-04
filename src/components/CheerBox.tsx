import { useState } from 'react';
import { errMsg, supabase } from '../lib/supabase';
import { useData, useStore } from '../lib/store';
import { Button, ErrorText, inputCls } from './ui';

export function CheerBox({ runnerId, trainingLogId, placeholder }: { runnerId: string | null; trainingLogId?: string; placeholder?: string }) {
  const d = useData();
  const { me, reload } = useStore();
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!msg.trim() || !me) return;
    setBusy(true);
    setErr('');
    const { error } = await supabase.from('cheers').insert({ event_id: d.event.id, runner_id: runnerId, participant_id: me.id, message: msg.trim(), training_log_id: trainingLogId ?? null });
    setBusy(false);
    if (error) return setErr(errMsg(error));
    setMsg('');
    reload();
  }
  return (
    <form onSubmit={send} className="space-y-2">
      <div className="flex gap-2">
        <input className={inputCls} value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={280} placeholder={placeholder ?? 'Jiayou! 💪'} />
        <Button type="submit" disabled={busy || !msg.trim()}>Cheer</Button>
      </div>
      <ErrorText>{err}</ErrorText>
    </form>
  );
}
