import { useState } from 'react';
import { DEFAULT_EVENT_CODE, errMsg, supabase } from '../lib/supabase';
import { useStore } from '../lib/store';
import type { ParticipantRow } from '../lib/rows';
import { Button, Card, ErrorText, Field, inputCls } from '../components/ui';
import { InstallHint } from '../components/InstallHint';

export default function Join() {
  const { setMe } = useStore();
  const params = new URLSearchParams(location.search);
  const [mode, setMode] = useState<'new' | 'back'>('new');
  const [code, setCode] = useState(params.get('code') ?? DEFAULT_EVENT_CODE);
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (!/^\d{4}$/.test(pin)) return setErr('PIN must be 4 digits');
    setBusy(true);
    try {
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) {
        const { error } = await supabase.auth.signInAnonymously();
        if (error) throw error;
      }
      const fn = mode === 'new' ? 'join_event' : 'recover_identity';
      const { data, error } = await supabase.rpc(fn, { p_code: code, p_name: name, p_pin: pin });
      if (error) throw error;
      setMe(data as ParticipantRow);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 pb-10 pt-10">
      <div className="mb-6 text-center">
        <div className="text-5xl">🏃‍♀️🏃</div>
        <h1 className="mt-2 text-3xl font-extrabold text-red-700">Jiayou Ledger</h1>
        <p className="mt-1 text-stone-600">Pledge to Jasmine and Aaron at the Singapore Marathon. Every dollar goes to the runner or to charity.</p>
      </div>
      <Card>
        <div className="mb-4 grid grid-cols-2 rounded-xl bg-orange-50 p-1 text-sm font-semibold">
          {(['new', 'back'] as const).map((m) => (
            <button key={m} onClick={() => setMode(m)} className={`rounded-lg py-2 ${mode === m ? 'bg-white shadow text-red-700' : 'text-stone-600'}`}>
              {m === 'new' ? 'New here' : "I've joined before"}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="space-y-3">
          <Field label="Event code">
            <input className={`${inputCls} uppercase tracking-widest`} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoCapitalize="characters" required />
          </Field>
          <Field label="Your name" hint={mode === 'new' ? 'Shown on the board, so pick one colleagues will recognise.' : 'Exactly as you joined.'}>
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required autoComplete="nickname" />
          </Field>
          <Field label="4-digit PIN" hint={mode === 'new' ? 'Lets you get back in on another phone. Not a password, just don’t forget it.' : undefined}>
            <input className={`${inputCls} tracking-[0.5em]`} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" pattern="\d{4}" required />
          </Field>
          <ErrorText>{err}</ErrorText>
          <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Joining…' : mode === 'new' ? 'Join' : 'Get back in'}</Button>
        </form>
      </Card>
      <InstallHint />
      <p className="mt-6 text-center text-xs text-stone-500">No payments happen in this app. It only keeps the ledger; people settle up among themselves afterwards.</p>
    </div>
  );
}
