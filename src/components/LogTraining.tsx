import { useState } from 'react';
import { formatHMS, parseHMS } from '../domain/time';
import { fillThird, formatPace, parsePace } from '../domain/training/pace';
import { mergeExtractions, type ExtractedSession, type ImageExtraction, type ScalarField } from '../domain/training/extraction';
import type { Activity } from '../domain/training/model';
import { todaySGT } from '../lib/format';
import { blobToBase64, reencodeImage } from '../lib/image';
import type { RunnerRow, TrainingLogRow } from '../lib/rows';
import { errMsg, supabase } from '../lib/supabase';
import { useData, useStore } from '../lib/store';
import { Button, ErrorText, Field, inputCls } from './ui';

interface Draft {
  key: string;
  id?: string;
  source: 'manual' | 'screenshot';
  run_date: string;
  start_time: string;
  activity: Activity | '';
  distance: string;
  duration: string;
  pace: string;
  effort: string;
  feeling: string;
  avg_hr: string;
  cadence: string;
  elev: string;
  kcal: string;
  notes: string;
  splits: unknown;
  images: Blob[]; // storable (non-map) screenshots or a photo
  keepImages: boolean;
  existingPaths: string[];
  ai_extracted: unknown;
  conflicts: Partial<Record<ScalarField, (string | number)[]>>;
}

const ACTIVITIES: Activity[] = ['easy', 'long', 'tempo', 'intervals', 'walk', 'other'];
const FEELINGS = ['😄', '🙂', '😐', '😮‍💨', '🥵'];
let k = 0;

function blank(runner: RunnerRow): Draft {
  return {
    key: `d${k++}`, source: 'manual', run_date: todaySGT(), start_time: '', activity: runner.kind === 'cutoff' ? 'walk' : '',
    distance: '', duration: '', pace: '', effort: '', feeling: '', avg_hr: '', cadence: '', elev: '', kcal: '', notes: '',
    splits: null, images: [], keepImages: true, existingPaths: [], ai_extracted: null, conflicts: {},
  };
}

function fromRow(l: TrainingLogRow): Draft {
  const s = (v: unknown) => (v == null ? '' : String(v));
  return {
    key: `d${k++}`, id: l.id, source: l.source, run_date: l.run_date, start_time: s(l.start_time).slice(0, 5), activity: l.activity ?? '',
    distance: s(Number(l.distance_km)), duration: formatHMS(l.duration_seconds), pace: '', effort: s(l.effort), feeling: s(l.feeling),
    avg_hr: s(l.avg_hr), cadence: s(l.cadence), elev: s(l.elev_m), kcal: s(l.kcal), notes: s(l.notes), splits: l.splits,
    images: [], keepImages: true, existingPaths: l.image_paths ?? [], ai_extracted: l.ai_extracted, conflicts: {},
  };
}

function fromExtraction(runner: RunnerRow, e: ExtractedSession, images: Blob[], conflicts: Draft['conflicts'], raw: unknown): Draft {
  const s = (v: unknown) => (v == null ? '' : String(v));
  return {
    ...blank(runner),
    source: 'screenshot',
    run_date: e.date ?? todaySGT(),
    start_time: e.start_time ?? '',
    activity: e.activity ?? (runner.kind === 'cutoff' ? 'walk' : ''),
    distance: s(e.distance_km),
    duration: e.duration_seconds ? formatHMS(e.duration_seconds) : '',
    pace: e.avg_pace_seconds && !(e.distance_km && e.duration_seconds) ? formatPace(e.avg_pace_seconds).replace('/km', '') : '',
    avg_hr: s(e.avg_hr), cadence: s(e.cadence), elev: s(e.elevation_m), kcal: s(e.kcal),
    splits: e.splits, images, conflicts, ai_extracted: raw,
  };
}

const methodKey = (runnerId: string) => `jiayou-log-method-${runnerId}`;

export function LogTraining({ runner, editing, onClose }: { runner: RunnerRow; editing?: TrainingLogRow | null; onClose: () => void }) {
  const d = useData();
  const { me, reload } = useStore();
  const [tab, setTabState] = useState<'manual' | 'screenshot'>(editing ? 'manual' : ((localStorage.getItem(methodKey(runner.id)) as 'manual' | 'screenshot') ?? (runner.kind === 'cutoff' ? 'screenshot' : 'manual')));
  const [backfill, setBackfill] = useState(false);
  const [drafts, setDrafts] = useState<Draft[]>(editing ? [fromRow(editing)] : tab === 'manual' ? [blank(runner)] : []);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  const setTab = (t: 'manual' | 'screenshot') => {
    setTabState(t);
    localStorage.setItem(methodKey(runner.id), t);
    setDrafts(t === 'manual' ? [blank(runner)] : []);
    setErr('');
  };
  const update = (key: string, patch: Partial<Draft>) => setDrafts((ds) => ds.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setErr('');
    setBusy('Reading your screenshots…');
    try {
      const blobs = await Promise.all([...files].map((f) => reencodeImage(f)));
      const images = await Promise.all(blobs.map(async (b) => ({ media_type: 'image/jpeg', data: await blobToBase64(b) })));
      let extracted: ImageExtraction[] = [];
      try {
        const { data, error } = await supabase.functions.invoke('extract-training', { body: { images, today: todaySGT() } });
        if (error) throw error;
        extracted = (data as { images: ImageExtraction[] }).images;
      } catch (e) {
        setErr(`Couldn’t read the numbers automatically (${errMsg(e)}). Fill them in below.`);
        extracted = blobs.map(() => ({ is_map: false, sessions: [] }));
      }
      const groups = backfill ? extracted.map((x, i) => ({ ex: [x], blobs: [blobs[i]] })) : [{ ex: extracted, blobs }];
      const next: Draft[] = [];
      for (const g of groups) {
        const m = mergeExtractions(g.ex);
        const storable = m.storableImageIndexes.map((i) => g.blobs[i]);
        if (!m.sessions.length) next.push({ ...blank(runner), source: 'screenshot', images: storable, ai_extracted: g.ex });
        else m.sessions.forEach((sess, i) => next.push(fromExtraction(runner, sess, i === 0 ? storable : [], m.conflicts, g.ex)));
      }
      setDrafts((ds) => [...ds, ...next]);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy('');
    }
  }

  async function post(withImages: boolean) {
    if (!me) return;
    setErr('');
    // Validate first
    const rows: { draft: Draft; distanceKm: number; durationSeconds: number; paceSeconds: number }[] = [];
    for (const dr of drafts) {
      const t = fillThird({
        distanceKm: dr.distance ? Number(dr.distance.replace(',', '.')) : null,
        durationSeconds: dr.duration ? parseHMS(dr.duration) : null,
        paceSeconds: dr.pace ? parsePace(dr.pace) : null,
      });
      if (!t) return setErr(`${dr.run_date}: fill in two of distance, duration and pace.`);
      if (!dr.run_date) return setErr('Date is required.');
      rows.push({ draft: dr, ...t });
    }
    setBusy('Posting…');
    try {
      for (const { draft: dr, distanceKm, durationSeconds, paceSeconds } of rows) {
        const paths = [...(withImages ? dr.existingPaths : [])];
        if (withImages && dr.keepImages) {
          for (const img of dr.images) {
            const path = `${d.event.id}/${runner.id}/${crypto.randomUUID()}.jpg`;
            const { error } = await supabase.storage.from('training').upload(path, img, { contentType: 'image/jpeg' });
            if (error) throw error;
            paths.push(path);
          }
        }
        const num = (s: string) => (s.trim() === '' ? null : Math.round(Number(s)));
        const payload = {
          event_id: d.event.id, runner_id: runner.id, source: dr.source, run_date: dr.run_date,
          start_time: dr.start_time || null, activity: dr.activity || null,
          distance_km: Math.round(distanceKm * 100) / 100, duration_seconds: durationSeconds, avg_pace_s: paceSeconds,
          avg_hr: num(dr.avg_hr), cadence: num(dr.cadence), elev_m: num(dr.elev), kcal: num(dr.kcal), splits: dr.splits ?? null,
          effort: num(dr.effort), feeling: dr.feeling || null, notes: dr.notes.trim() || null,
          image_paths: paths, ai_extracted: dr.ai_extracted ?? null,
        };
        const { error } = dr.id
          ? await supabase.from('training_logs').update(payload).eq('id', dr.id)
          : await supabase.from('training_logs').insert({ ...payload, posted_by_participant_id: me.id });
        if (error) throw error;
      }
      await reload();
      onClose();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy('');
    }
  }

  async function remove() {
    if (!editing || !confirm('Delete this session?')) return;
    if (editing.image_paths?.length) await supabase.storage.from('training').remove(editing.image_paths);
    await supabase.from('training_logs').delete().eq('id', editing.id);
    await reload();
    onClose();
  }

  const hasImages = drafts.some((x) => x.images.length || x.existingPaths.length);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-4 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">{editing ? 'Edit session' : `Log training for ${runner.name}`}</h2>
          <button onClick={onClose} className="text-2xl text-stone-400" aria-label="Close">×</button>
        </div>
        {!editing && (
          <>
            <div className="mb-2 grid grid-cols-2 rounded-xl bg-orange-50 p-1 text-sm font-semibold">
              {(['screenshot', 'manual'] as const).map((t) => (
                <button key={t} onClick={() => setTab(t)} className={`rounded-lg py-2 ${tab === t ? 'bg-white text-red-700 shadow' : 'text-stone-600'}`}>
                  {t === 'screenshot' ? '📸 Upload screenshot' : '✍️ Enter manually'}
                </button>
              ))}
            </div>
            <label className="mb-3 flex items-center gap-2 text-sm text-stone-600">
              <input type="checkbox" checked={backfill} onChange={(e) => setBackfill(e.target.checked)} />
              Backfill several past sessions
            </label>
          </>
        )}

        {tab === 'screenshot' && !editing && (
          <div className="mb-3">
            <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-orange-300 p-5 text-center hover:bg-orange-50">
              <span className="block text-3xl">📸</span>
              <span className="block font-semibold">{drafts.length ? 'Add more screenshots' : 'Choose screenshots'}</span>
              <span className="block text-xs text-stone-500">
                {backfill ? 'One screenshot per session.' : 'Summary + splits (+ map) of one workout. Maps are read but never stored.'} Images only, max 10 MB each.
              </span>
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
            </label>
          </div>
        )}

        {busy && <p className="mb-3 animate-pulse rounded-lg bg-sky-50 p-2 text-sm text-sky-800">{busy}</p>}
        <ErrorText>{err}</ErrorText>

        <div className="space-y-4">
          {drafts.map((dr, i) => (
            <DraftForm key={dr.key} draft={dr} index={i} multi={drafts.length > 1} onChange={(p) => update(dr.key, p)} onRemove={() => setDrafts((ds) => ds.filter((x) => x.key !== dr.key))} />
          ))}
        </div>

        {tab === 'manual' && backfill && !editing && (
          <Button variant="secondary" className="mt-3 w-full" onClick={() => setDrafts((ds) => [...ds, blank(runner)])}>+ Another session</Button>
        )}

        {drafts.length > 0 && (
          <div className="mt-4 space-y-2">
            {hasImages ? (
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={() => post(true)} disabled={!!busy}>Post with screenshot</Button>
                <Button variant="secondary" onClick={() => post(false)} disabled={!!busy}>Post stats only</Button>
              </div>
            ) : (
              <Button className="w-full" onClick={() => post(true)} disabled={!!busy}>{editing ? 'Save' : drafts.length > 1 ? `Post ${drafts.length} sessions` : 'Post'}</Button>
            )}
            {editing && <Button variant="danger" className="w-full" onClick={remove}>Delete session</Button>}
          </div>
        )}
      </div>
    </div>
  );
}

function DraftForm({ draft: dr, index, multi, onChange, onRemove }: { draft: Draft; index: number; multi: boolean; onChange: (p: Partial<Draft>) => void; onRemove: () => void }) {
  const [more, setMore] = useState(false);
  const t = fillThird({
    distanceKm: dr.distance ? Number(dr.distance.replace(',', '.')) : null,
    durationSeconds: dr.duration ? parseHMS(dr.duration) : null,
    paceSeconds: dr.pace ? parsePace(dr.pace) : null,
  });
  const conflictFor = (f: ScalarField) => dr.conflicts[f];
  const ConflictPick = ({ f, set }: { f: ScalarField; set: (v: string) => void }) => {
    const c = conflictFor(f);
    if (!c) return null;
    return (
      <span className="mt-1 flex flex-wrap gap-1 text-xs">
        <span className="text-amber-700">Screenshots disagree:</span>
        {c.map((v) => (
          <button key={String(v)} type="button" className="rounded bg-amber-100 px-1.5" onClick={() => set(f === 'duration_seconds' ? formatHMS(Number(v)) : String(v))}>
            {f === 'duration_seconds' ? formatHMS(Number(v)) : String(v)}
          </button>
        ))}
      </span>
    );
  };

  return (
    <div className="rounded-2xl bg-orange-50/50 p-3 ring-1 ring-orange-100">
      {multi && (
        <div className="mb-2 flex justify-between text-sm font-semibold">
          <span>Session {index + 1}</span>
          <button className="text-stone-400" onClick={onRemove}>Remove</button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Date">
          <input type="date" className={inputCls} value={dr.run_date} onChange={(e) => onChange({ run_date: e.target.value })} max={todaySGT()} />
          <ConflictPick f="date" set={(v) => onChange({ run_date: v })} />
        </Field>
        <Field label="Distance (km)">
          <input className={inputCls} inputMode="decimal" placeholder="8.4" value={dr.distance} onChange={(e) => onChange({ distance: e.target.value })} />
          <ConflictPick f="distance_km" set={(v) => onChange({ distance: v })} />
        </Field>
        <Field label="Duration (h:mm:ss)">
          <input className={inputCls} inputMode="numeric" placeholder="1:15:00" value={dr.duration} onChange={(e) => onChange({ duration: e.target.value })} />
          <ConflictPick f="duration_seconds" set={(v) => onChange({ duration: v })} />
        </Field>
        <Field label="or Pace (min:sec /km)">
          <input className={inputCls} inputMode="numeric" placeholder="9:15" value={dr.pace} onChange={(e) => onChange({ pace: e.target.value })} />
        </Field>
      </div>
      <p className="mt-1 text-xs text-stone-500">
        {t ? <>= {t.distanceKm} km · {formatHMS(t.durationSeconds)} · {formatPace(t.paceSeconds)}</> : 'Fill in any two; we’ll work out the third.'}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {ACTIVITIES.map((a) => (
          <button key={a} type="button" onClick={() => onChange({ activity: dr.activity === a ? '' : a })} className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${dr.activity === a ? 'bg-red-600 text-white' : 'bg-white ring-1 ring-stone-200'}`}>{a}</button>
        ))}
      </div>
      <button type="button" className="mt-2 text-sm text-red-700 underline" onClick={() => setMore(!more)}>{more ? 'Fewer details' : 'More details (effort, HR, notes, photo)'}</button>
      {more && (
        <div className="mt-2 space-y-2">
          <div className="flex items-center gap-1">
            <span className="mr-1 text-sm text-stone-600">Felt</span>
            {FEELINGS.map((f) => <button key={f} type="button" onClick={() => onChange({ feeling: dr.feeling === f ? '' : f })} className={`rounded-lg p-1 text-2xl ${dr.feeling === f ? 'bg-red-100' : ''}`}>{f}</button>)}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Effort 1–5"><input className={inputCls} inputMode="numeric" value={dr.effort} onChange={(e) => onChange({ effort: e.target.value.replace(/[^1-5]/g, '').slice(0, 1) })} /></Field>
            <Field label="Avg HR"><input className={inputCls} inputMode="numeric" value={dr.avg_hr} onChange={(e) => onChange({ avg_hr: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="Start time"><input type="time" className={inputCls} value={dr.start_time} onChange={(e) => onChange({ start_time: e.target.value })} /></Field>
          </div>
          {dr.source === 'screenshot' && (
            <div className="grid grid-cols-3 gap-2">
              <Field label="Cadence"><input className={inputCls} inputMode="numeric" value={dr.cadence} onChange={(e) => onChange({ cadence: e.target.value.replace(/\D/g, '') })} /></Field>
              <Field label="Elev. (m)"><input className={inputCls} inputMode="numeric" value={dr.elev} onChange={(e) => onChange({ elev: e.target.value.replace(/\D/g, '') })} /></Field>
              <Field label="kcal"><input className={inputCls} inputMode="numeric" value={dr.kcal} onChange={(e) => onChange({ kcal: e.target.value.replace(/\D/g, '') })} /></Field>
            </div>
          )}
          <Field label="Notes"><textarea className={inputCls} rows={2} maxLength={1000} value={dr.notes} onChange={(e) => onChange({ notes: e.target.value })} /></Field>
          {dr.source === 'manual' && (
            <Field label="Photo (optional)" hint="A selfie, the route sign… Location data is stripped.">
              <input type="file" accept="image/*" onChange={async (e) => { const f = e.target.files?.[0]; if (f) onChange({ images: [await reencodeImage(f)] }); }} />
            </Field>
          )}
        </div>
      )}
      {(dr.images.length > 0 || dr.existingPaths.length > 0) && (
        <p className="mt-2 text-xs text-stone-500">📎 {dr.images.length + dr.existingPaths.length} image(s) attached</p>
      )}
    </div>
  );
}
