import { useEffect, useState } from 'react';
import { formatHMS } from '../domain/time';
import { formatPace } from '../domain/training/pace';
import { describeSession, sessionStats } from '../domain/training/sessionStats';
import { fmtDate } from '../lib/format';
import { toLog, type TrainingLogRow } from '../lib/rows';
import { supabase } from '../lib/supabase';
import { useData, useStore } from '../lib/store';
import { Card, Pill } from './ui';

const ACT_LABEL: Record<string, string> = { easy: 'Easy', long: 'Long', tempo: 'Tempo', intervals: 'Intervals', walk: 'Walk', other: 'Other' };

export function SessionCard({ log, canEdit, onEdit }: { log: TrainingLogRow; canEdit: boolean; onEdit: (l: TrainingLogRow) => void }) {
  const d = useData();
  const { me, reload } = useStore();
  const runner = d.runners.find((r) => r.id === log.runner_id)!;
  const all = d.logs.filter((l) => l.runner_id === log.runner_id).map(toLog);
  const stats = sessionStats(toLog(log), all, runner.kind === 'cutoff' ? 'walk' : 'run');
  const lines = describeSession(stats);
  const [urls, setUrls] = useState<string[]>([]);

  useEffect(() => {
    if (!log.image_paths?.length) return;
    supabase.storage.from('training').createSignedUrls(log.image_paths, 3600).then(({ data }) => setUrls((data ?? []).map((x) => x.signedUrl).filter(Boolean) as string[]));
  }, [log.image_paths]);

  async function toggleHidden() {
    await supabase.from('training_logs').update({ hidden: !log.hidden }).eq('id', log.id);
    reload();
  }

  return (
    <Card className={log.hidden ? 'opacity-50' : ''}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs text-stone-500">{fmtDate(log.run_date)}{log.start_time ? ` · ${log.start_time.slice(0, 5)}` : ''}</p>
          <p className="text-lg font-bold">{Number(log.distance_km)} km <span className="font-normal text-stone-500">in</span> {formatHMS(log.duration_seconds)}</p>
          <p className="text-sm text-stone-600">{formatPace(stats.paceSeconds)}{log.avg_hr ? ` · ♥ ${log.avg_hr}` : ''}{log.elev_m ? ` · ↑${log.elev_m} m` : ''}{log.kcal ? ` · ${log.kcal} kcal` : ''}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          {log.activity && <Pill>{ACT_LABEL[log.activity]}</Pill>}
          {log.feeling && <span className="text-xl">{log.feeling}</span>}
          {log.effort && <span className="text-xs text-stone-500">effort {log.effort}/5</span>}
        </div>
      </div>
      {lines.length > 0 && <ul className="mt-2 flex flex-wrap gap-1.5">{lines.map((l) => <li key={l}><Pill tone="amber">{l}</Pill></li>)}</ul>}
      {log.notes && <p className="mt-2 text-sm text-stone-700">{log.notes}</p>}
      {Array.isArray(log.splits) && log.splits.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-stone-600">Splits ({(log.splits as unknown[]).length})</summary>
          <table className="mt-1 w-full text-xs tabular-nums">
            <tbody>
              {(log.splits as { km?: number; time_seconds?: number; pace_seconds?: number; hr?: number }[]).map((s, i) => (
                <tr key={i} className="border-t border-stone-100"><td>{s.km ?? i + 1} km</td><td>{s.time_seconds ? formatHMS(s.time_seconds) : ''}</td><td>{formatPace(s.pace_seconds)}</td><td>{s.hr ? `♥ ${s.hr}` : ''}</td></tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
      {urls.length > 0 && (
        <div className="mt-2 flex gap-2 overflow-x-auto">
          {urls.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="Training screenshot" className="h-32 rounded-lg object-cover" /></a>)}
        </div>
      )}
      {(canEdit || me?.is_admin) && (
        <div className="mt-2 flex gap-3 text-xs">
          {canEdit && <button className="text-red-700 underline" onClick={() => onEdit(log)}>Edit</button>}
          {me?.is_admin && <button className="text-stone-500 underline" onClick={toggleHidden}>{log.hidden ? 'Unhide' : 'Hide'}</button>}
          <span className="text-stone-400">{log.source === 'screenshot' ? '📸 from screenshot' : '✍️ manual'}</span>
        </div>
      )}
    </Card>
  );
}
