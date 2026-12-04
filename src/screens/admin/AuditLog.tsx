import { useEffect, useState } from 'react';
import { fmtDateTime } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import { useData } from '../../lib/store';
import { Card } from '../../components/ui';

interface Row { id: number; actor: string; action: string; payload: unknown; created_at: string }

export function AuditLog() {
  const d = useData();
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    supabase.from('admin_actions').select('*').eq('event_id', d.event.id).order('created_at', { ascending: false }).limit(25)
      .then(({ data }) => setRows((data ?? []) as Row[]));
  }, [d]);
  const who = (actor: string) => actor.startsWith('participant:') ? d.participants.find((p) => p.id === actor.slice(12))?.display_name ?? actor : actor;
  return (
    <Card>
      <details>
        <summary className="cursor-pointer font-bold">Admin log</summary>
        <ul className="mt-2 space-y-1 text-xs">
          {rows.map((r) => <li key={r.id}><span className="text-stone-400">{fmtDateTime(r.created_at)}</span> · {who(r.actor)} · <b>{r.action}</b> {r.payload ? <code className="text-stone-500">{JSON.stringify(r.payload)}</code> : null}</li>)}
        </ul>
      </details>
    </Card>
  );
}
