import { formatSGD } from '../domain/money';
import { computeSettlement, type SettlementLine } from '../domain/settlement';
import { nameOf, settlementInput, useData, useStore } from '../lib/store';
import { Card } from '../components/ui';

export default function Settlement() {
  const d = useData();
  const { me } = useStore();
  if (d.event.status !== 'finalised') {
    return (
      <Card>
        <h1 className="text-xl font-bold">Settlement</h1>
        <p className="mt-2 text-sm text-stone-600">Who-owes-what appears here once the organiser finalises results after the race.</p>
      </Card>
    );
  }
  let lines: SettlementLine[] = [];
  try {
    lines = computeSettlement(settlementInput(d));
  } catch (e) {
    return <Card><p className="text-sm text-red-700">Settlement can’t be computed yet: {(e as Error).message}</p></Card>;
  }
  const runnerName = (id: string) => d.runners.find((r) => r.id === id)?.name ?? '';
  const pledgeLines = lines.filter((l) => l.source === 'pledge');
  const stakeLines = lines.filter((l) => l.source === 'self_stake');
  const people = [...new Set(pledgeLines.map((l) => l.participantId!))].sort((a, b) => (a === me?.id ? -1 : b === me?.id ? 1 : nameOf(d, a).localeCompare(nameOf(d, b))));
  const charityTotal = lines.filter((l) => l.destination === 'charity').reduce((s, l) => s + l.amountCents, 0);
  const sum = (ls: SettlementLine[]) => ls.reduce((s, l) => s + l.amountCents, 0);
  const DonateBtn = () =>
    d.event.charity_url ? (
      <a href={d.event.charity_url} target="_blank" rel="noreferrer" className="inline-block rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white">Donate on Giving.sg</a>
    ) : null;

  return (
    <div className="space-y-4">
      <h1 className="px-1 text-2xl font-extrabold">Settlement 🏅</h1>
      <p className="px-1 text-sm text-stone-600">Amounts only. Pay each other directly however you normally do; this app never handles money.</p>

      <Card>
        <h2 className="mb-2 font-bold">By person</h2>
        <ul className="divide-y divide-orange-50">
          {people.map((pid) => {
            const mine = pledgeLines.filter((l) => l.participantId === pid);
            const toRunners = d.runners.map((r) => ({ r, c: sum(mine.filter((l) => l.runnerId === r.id && l.destination === 'runner')) })).filter((x) => x.c > 0);
            const charity = sum(mine.filter((l) => l.destination === 'charity'));
            const refund = sum(mine.filter((l) => l.destination === 'refund'));
            const you = pid === me?.id;
            const parts = [...toRunners.map((x) => `${x.r.name} ${formatSGD(x.c)}`), ...(charity ? [`${formatSGD(charity)} to ${d.event.charity_name}`] : [])];
            return (
              <li key={pid} className={`py-2 ${you ? 'rounded-lg bg-red-50 px-2' : ''}`}>
                <p className="text-sm">
                  <b>{you ? 'You' : nameOf(d, pid)}</b> {parts.length ? <>{you ? 'owe' : 'owes'} {parts.join(', ')}</> : 'owe nothing'}
                  {charity > 0 && <> <DonateBtn /></>}
                </p>
                {refund > 0 && <p className="text-xs text-stone-500">{formatSGD(refund)} not due (refunded: safety first / race change / refund setting).</p>}
              </li>
            );
          })}
        </ul>
      </Card>

      {d.runners.map((r) => {
        const incoming = pledgeLines.filter((l) => l.runnerId === r.id && l.destination === 'runner');
        return (
          <Card key={r.id}>
            <h2 className="font-bold">{r.name} receives {formatSGD(sum(incoming))}</h2>
            <ul className="mt-1 text-sm text-stone-700">
              {incoming.map((l) => <li key={l.participantId}>{nameOf(d, l.participantId)}: {formatSGD(l.amountCents)}</li>)}
            </ul>
          </Card>
        );
      })}

      <Card>
        <h2 className="font-bold">{formatSGD(charityTotal)} goes to {d.event.charity_name}</h2>
        <p className="mt-1 text-sm text-stone-600">
          {d.event.charity_collection === 'self' ? 'Each person donates their own share directly.' : 'The organiser collects the charity shares and donates once.'} <DonateBtn />
        </p>
        {stakeLines.map((l) => (
          <p key={l.runnerId} className="mt-1 text-sm">
            {runnerName(l.runnerId)}’s self-stake ({formatSGD(l.amountCents)}): {l.destination === 'charity' ? `goes to ${d.event.charity_name}` : 'returned'}.
          </p>
        ))}
      </Card>
    </div>
  );
}
