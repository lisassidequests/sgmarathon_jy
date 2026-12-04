import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { formatSGD } from '../domain/money';
import { liveTotals } from '../domain/settlement';
import { buildFeed } from '../lib/feed';
import { displayedReadiness } from '../lib/readiness';
import { toRunner, type TrainingLogRow } from '../lib/rows';
import { rungsFor, rungIdOf } from '../lib/rungs';
import { STATUS_LABEL, STATUS_TONE } from '../lib/status';
import { errMsg, supabase } from '../lib/supabase';
import { settlementInput, useData, useStore } from '../lib/store';
import { AmountStepper, Button, Card, ErrorText, Pill, Stat } from '../components/ui';
import { Ladder, type LadderRow } from '../components/Ladder';
import { PledgeComposer } from '../components/PledgeComposer';
import { TrainingDashboard } from '../components/TrainingDashboard';
import { SessionCard } from '../components/SessionCard';
import { LogTraining } from '../components/LogTraining';
import { CheerBox } from '../components/CheerBox';
import { Feed } from '../components/Feed';

export default function RunnerPage() {
  const { id } = useParams();
  const d = useData();
  const { me, pledgesOpen } = useStore();
  const runner = d.runners.find((r) => r.id === id);
  const [selected, setSelected] = useState<string | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [editing, setEditing] = useState<TrainingLogRow | null>(null);

  const isSelf = !!runner && me?.runner_id === runner.id;
  const canLog = isSelf || !!me?.is_admin;
  const ready = runner ? displayedReadiness(d, runner, pledgesOpen) : null;

  // After an automatic lock, the runner's (or an admin's) device freezes the readiness snapshot.
  useEffect(() => {
    if (runner && ready?.needsSnapshot && (isSelf || me?.is_admin)) {
      supabase.rpc('set_readiness_snapshot_if_null', { p_runner: runner.id, p_snapshot: ready.readiness }).then(() => undefined);
    }
  }, [runner, ready?.needsSnapshot, isSelf, me?.is_admin, ready?.readiness]);

  if (!runner || !ready) return <p>Runner not found.</p>;

  const input = settlementInput(d);
  const totals = liveTotals(toRunner(runner, d.participants), input);
  const res = d.results.find((r) => r.runner_id === runner.id);
  const status = res?.status ?? 'pending';
  const rungs = rungsFor(d, runner.id);
  const pledges = d.pledges.filter((p) => p.runner_id === runner.id);
  const highlightIds = new Set(ready.readiness.kind === 'time' ? ready.readiness.clearedGateIds : []);
  const rows: LadderRow[] = rungs.map((r) => ({
    ...r,
    totalCents: pledges.filter((p) => rungIdOf(p) === r.id).reduce((s, p) => s + p.amount, 0),
    myCents: pledges.filter((p) => rungIdOf(p) === r.id && p.participant_id === me?.id).reduce((s, p) => s + p.amount, 0),
    highlight: highlightIds.has(r.id),
    isNext: r.id === totals.nextRungId && status === 'running',
  }));
  const logs = d.logs.filter((l) => l.runner_id === runner.id).sort((a, b) => b.run_date.localeCompare(a.run_date) || b.created_at.localeCompare(a.created_at));
  const canPledge = pledgesOpen && !!runner.consent_at;

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-extrabold">{runner.name} {runner.kind === 'cutoff' ? '🚶‍♀️' : '🏃'}</h1>
            <p className="text-sm text-stone-500">{runner.kind === 'cutoff' ? 'Walking the full marathon. Goal: beat every cut-off.' : 'First full marathon. Goal: best possible time (any finish is a PB!).'}</p>
          </div>
          {!runner.consent_at ? <Pill tone="amber">Pending consent</Pill> : <Pill tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Pill>}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-orange-50/60 p-2">
          <Stat label="Unlocked" value={formatSGD(totals.unlockedCents)} tone="text-green-700" />
          <Stat label="At stake" value={formatSGD(totals.atStakeCents)} />
          <Stat label={`To charity`} value={formatSGD(totals.toCharityCents)} tone="text-sky-700" />
        </div>
        <p className="mt-3 rounded-xl bg-sky-50 p-2 text-sm text-sky-900">🩺 <b>Safety first, nothing is forfeited.</b> If {runner.name} stops on medical advice, or the race is cancelled, every pledge on an uncleared {runner.kind === 'cutoff' ? 'checkpoint' : 'gate'} goes back to the pledger.</p>
      </Card>

      {isSelf && <RunnerSettings runnerId={runner.id} />}

      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">Training</h2>
          {canLog && <Button className="!px-3 !py-1.5 text-sm" onClick={() => { setEditing(null); setLogOpen(true); }}>+ Log training</Button>}
        </div>
        <TrainingDashboard runner={runner} readiness={ready.readiness} frozen={ready.frozen} />
      </Card>

      <Card>
        <h2 className="mb-1 text-lg font-bold">{runner.kind === 'cutoff' ? 'Checkpoint ladder' : 'Time-gate ladder'}</h2>
        <p className="mb-3 text-xs text-stone-500">
          {runner.kind === 'cutoff'
            ? 'A checkpoint counts only once an admin confirms she cleared it. Cut-off times are nominal and may shift on the day.'
            : 'A gate clears when his official chip time is at or under the target. Blue = what his training predicts.'}
        </p>
        <Ladder rows={rows} onPick={canPledge ? setSelected : undefined} selectedId={selected} />
        <div className="mt-4">
          {!runner.consent_at ? (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">⏳ Waiting for {runner.name} to confirm they’re happy to take part. Pledges open once they do.</p>
          ) : !pledgesOpen ? (
            <p className="rounded-xl bg-stone-50 p-3 text-sm text-stone-700">🔒 Pledges are locked.</p>
          ) : (
            <PledgeComposer runnerId={runner.id} rungs={rungs} selectedId={selected} onSelect={setSelected} />
          )}
        </div>
        {runner.self_stake_amount > 0 && (
          <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-900">
            💪 <b>{runner.name}’s own stake: {formatSGD(runner.self_stake_amount)}.</b> Finish → it comes back. Stop for non-medical reasons → it goes to {d.event.charity_name}.
          </p>
        )}
      </Card>

      {logs.length > 0 && (
        <div className="space-y-3">
          <h2 className="px-1 text-lg font-bold">Sessions</h2>
          {logs.map((l) => (
            <SessionCard key={l.id} log={l} canEdit={canLog} onEdit={(x) => { setEditing(x); setLogOpen(true); }} />
          ))}
        </div>
      )}

      <Card>
        <h2 className="mb-2 text-lg font-bold">Cheer wall</h2>
        <CheerBox runnerId={runner.id} placeholder={`Jiayou ${runner.name}! 💪`} />
        <Feed items={buildFeed(d, runner.id)} />
      </Card>

      {logOpen && <LogTraining runner={runner} editing={editing} onClose={() => { setLogOpen(false); setEditing(null); }} />}
    </div>
  );
}

function RunnerSettings({ runnerId }: { runnerId: string }) {
  const d = useData();
  const { reload, pledgesOpen } = useStore();
  const runner = d.runners.find((r) => r.id === runnerId)!;
  const [stake, setStake] = useState(runner.self_stake_amount);
  const [dest, setDest] = useState(runner.unreleased_destination);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);

  async function save(consent?: boolean) {
    setBusy(true);
    setErr('');
    setSaved(false);
    const { error } = await supabase.rpc('update_my_runner_settings', {
      p_runner: runnerId, p_consent: consent ?? null, p_self_stake_cents: stake, p_unreleased_destination: dest,
    });
    setBusy(false);
    if (error) return setErr(errMsg(error));
    setSaved(true);
    reload();
  }

  return (
    <Card className="ring-2 ring-red-200">
      <h2 className="mb-2 text-lg font-bold">Your runner settings</h2>
      {!runner.consent_at ? (
        <div className="mb-3 rounded-xl bg-amber-50 p-3 text-sm">
          <p className="mb-2">Colleagues can pledge money tied to your race. It always goes <b>to you</b> or <b>to charity</b>; nobody profits if you miss a target, and stopping for safety costs nothing. Happy to take part?</p>
          <Button onClick={() => save(true)} disabled={busy}>Yes, I’m in. Open my page for pledges</Button>
        </div>
      ) : (
        <p className="mb-3 text-sm text-green-800">✅ You confirmed consent. Your page is open for pledges.</p>
      )}
      <fieldset disabled={!pledgesOpen || busy} className="space-y-3">
        <div>
          <p className="text-sm font-medium">Self-stake (optional): your own money on the line</p>
          <p className="mb-1 text-xs text-stone-500">Finish → you get it back. DNF (non-medical) or DNS → it goes to {d.event.charity_name}.</p>
          <AmountStepper value={stake} onChange={setStake} max={20000} min={0} />
        </div>
        <div>
          <p className="text-sm font-medium">Pledges on rungs you don’t clear go…</p>
          <div className="mt-1 flex gap-2 text-sm">
            {(['charity', 'refund'] as const).map((v) => (
              <label key={v} className={`flex-1 cursor-pointer rounded-xl p-2 text-center ring-1 ${dest === v ? 'bg-red-50 ring-red-400' : 'ring-stone-200'}`}>
                <input type="radio" className="hidden" checked={dest === v} onChange={() => setDest(v)} />
                {v === 'charity' ? `to ${d.event.charity_name}` : 'back to the pledger'}
              </label>
            ))}
          </div>
        </div>
        <Button variant="secondary" onClick={() => save()} className="w-full">Save settings</Button>
      </fieldset>
      {!pledgesOpen && <p className="mt-2 text-xs text-stone-500">Settings are locked now that pledges have locked.</p>}
      <ErrorText>{err}</ErrorText>
      {saved && <p className="mt-2 text-sm text-green-700">Saved.</p>}
    </Card>
  );
}
