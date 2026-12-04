import { useState } from 'react';
import { isoToSgtLocal, sgtLocalToIso } from '../../lib/csv';
import { errMsg, supabase } from '../../lib/supabase';
import { useData, useStore } from '../../lib/store';
import { Button, Card, ErrorText, Field, inputCls } from '../../components/ui';

export function EventSetup() {
  const d = useData();
  const { reload } = useStore();
  const e = d.event;
  const [name, setName] = useState(e.name);
  const [flagOff, setFlagOff] = useState(isoToSgtLocal(e.flag_off_at));
  const [penF, setPenF] = useState(e.pen_start_times?.F ?? '');
  const [pens, setPens] = useState(JSON.stringify(e.pen_start_times ?? {}));
  const [charity, setCharity] = useState(e.charity_name);
  const [url, setUrl] = useState(e.charity_url ?? '');
  const [collection, setCollection] = useState(e.charity_collection);
  const [cap, setCap] = useState(String(e.pledge_cap_cents / 100));
  const [newPass, setNewPass] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  async function save() {
    setErr(''); setMsg('');
    let penTimes: Record<string, string>;
    try { penTimes = JSON.parse(pens || '{}'); } catch { return setErr('Pen start times must be JSON like {"F":"05:15"}'); }
    if (penF) penTimes.F = penF; else delete penTimes.F;
    const capCents = Math.round(Number(cap) * 100);
    const { error } = await supabase.from('events').update({
      name, pen_start_times: penTimes, charity_name: charity, charity_url: url || null, charity_collection: collection, pledge_cap_cents: capCents,
    }).eq('id', e.id);
    if (error) return setErr(errMsg(error));
    const iso = sgtLocalToIso(flagOff);
    if (iso !== new Date(e.flag_off_at).toISOString()) {
      const { error: e2 } = await supabase.rpc('admin_set_flag_off', { p_event: e.id, p_flag_off_at: iso });
      if (e2) return setErr(errMsg(e2));
    }
    setMsg('Saved.');
    reload();
  }
  async function changePass() {
    setErr(''); setMsg('');
    const { error } = await supabase.rpc('admin_set_passphrase', { p_event: e.id, p_new: newPass });
    if (error) return setErr(errMsg(error));
    setNewPass(''); setMsg('Passphrase changed.');
  }

  return (
    <Card>
      <h2 className="mb-3 text-lg font-bold">Event</h2>
      <div className="space-y-3">
        <Field label="Name"><input className={inputCls} value={name} onChange={(x) => setName(x.target.value)} /></Field>
        <Field label="Join code"><input className={inputCls} value={e.join_code} readOnly /></Field>
        <Field label="Flag-off (SGT) — pledges auto-lock here"><input type="datetime-local" className={inputCls} value={flagOff} onChange={(x) => setFlagOff(x.target.value)} /></Field>
        <Field label="Pen F wave start (HH:MM, SGT)" hint="From the official Runner Information Guide. Until set, readiness uses the 4:30am flag-off and says “provisional”.">
          <input type="time" className={inputCls} value={penF} onChange={(x) => setPenF(x.target.value)} />
        </Field>
        <Field label="All pen start times (JSON, advanced)"><input className={inputCls} value={pens} onChange={(x) => setPens(x.target.value)} /></Field>
        <Field label="Charity"><input className={inputCls} value={charity} onChange={(x) => setCharity(x.target.value)} /></Field>
        <Field label="Charity donation link"><input className={inputCls} value={url} onChange={(x) => setUrl(x.target.value)} /></Field>
        <Field label="Charity shares are donated by">
          <select className={inputCls} value={collection} onChange={(x) => setCollection(x.target.value as 'self' | 'organiser')}>
            <option value="self">Each pledger directly</option>
            <option value="organiser">The organiser (collects and donates once)</option>
          </select>
        </Field>
        <Field label="Cap per person per runner ($)" hint="Change before pledges open; existing pledges above a lower cap stay as they are.">
          <input className={inputCls} inputMode="decimal" value={cap} onChange={(x) => setCap(x.target.value)} />
        </Field>
        <ErrorText>{err}</ErrorText>
        {msg && <p className="text-sm text-green-700">{msg}</p>}
        <Button onClick={save} className="w-full">Save event</Button>
        <div className="flex gap-2 border-t border-orange-100 pt-3">
          <input type="password" className={inputCls} placeholder="New admin passphrase" value={newPass} onChange={(x) => setNewPass(x.target.value)} />
          <Button variant="secondary" onClick={changePass} disabled={newPass.length < 8}>Change</Button>
        </div>
      </div>
    </Card>
  );
}
