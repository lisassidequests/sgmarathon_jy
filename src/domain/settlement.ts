import { isCheckpointCleared, isGateCleared } from './gates';
import type { Checkpoint, Pledge, Result, Runner, TimeGate } from './types';
import { isFinal } from './types';

export type LineDestination = 'runner' | 'charity' | 'refund';

export interface SettlementLine {
  /** Pledger for pledge lines; the runner's participant (if linked) for self-stake lines. */
  participantId: string | null;
  runnerId: string;
  source: 'pledge' | 'self_stake';
  /** pledge: runner = pay the runner, charity = donate, refund = owe nothing.
   *  self_stake: runner = returned to runner (nothing owed), charity = runner donates, refund = returned. */
  destination: LineDestination;
  amountCents: number;
  pledgeIds: string[];
}

export interface SettlementInput {
  runners: Runner[];
  checkpoints: Checkpoint[];
  timeGates: TimeGate[];
  pledges: Pledge[];
  results: Result[];
}

export type PledgeOutcome = 'cleared' | 'unreleased' | 'refunded' | 'pending';

/** Where a single pledge ends up (or 'pending' while the result is not final / rung not yet cleared). */
export function pledgeOutcome(p: Pledge, input: Omit<SettlementInput, 'pledges'>): { outcome: PledgeOutcome; destination: LineDestination | null } {
  const runner = input.runners.find((r) => r.id === p.runnerId);
  if (!runner) throw new Error(`Unknown runner ${p.runnerId}`);
  const result = input.results.find((r) => r.runnerId === p.runnerId);

  if (p.kind === 'jiayou') return { outcome: 'cleared', destination: 'runner' };

  let cleared = false;
  if (p.kind === 'milestone') {
    const cp = input.checkpoints.find((c) => c.id === p.checkpointId);
    if (!cp) throw new Error(`Pledge ${p.id} has no checkpoint`);
    cleared = isCheckpointCleared(cp, result);
  } else {
    const gate = input.timeGates.find((g) => g.id === p.timeGateId);
    if (!gate) throw new Error(`Pledge ${p.id} has no time gate`);
    cleared = isGateCleared(gate, result);
  }
  if (cleared) return { outcome: 'cleared', destination: 'runner' };
  if (!result || !isFinal(result.status)) return { outcome: 'pending', destination: null };
  if (result.status === 'medical' || result.status === 'cancelled') return { outcome: 'refunded', destination: 'refund' };
  const dest = runner.unreleasedDestination;
  return { outcome: dest === 'refund' ? 'refunded' : 'unreleased', destination: dest };
}

function selfStakeDestination(status: Result['status']): LineDestination {
  switch (status) {
    case 'finished':
      return 'runner';
    case 'cut':
    case 'dns':
      return 'charity';
    default:
      return 'refund'; // medical, cancelled
  }
}

/**
 * Pure settlement (§3.4). Requires a final result for every runner that has pledges or a self-stake.
 * Lines are aggregated per (participant, runner, source, destination).
 */
export function computeSettlement(input: SettlementInput): SettlementLine[] {
  const lines = new Map<string, SettlementLine>();
  const add = (l: Omit<SettlementLine, 'pledgeIds'>, pledgeId?: string) => {
    const key = [l.participantId, l.runnerId, l.source, l.destination].join('|');
    const cur = lines.get(key);
    if (cur) {
      cur.amountCents += l.amountCents;
      if (pledgeId) cur.pledgeIds.push(pledgeId);
    } else {
      lines.set(key, { ...l, pledgeIds: pledgeId ? [pledgeId] : [] });
    }
  };

  const resultFor = (runnerId: string) => {
    const r = input.results.find((x) => x.runnerId === runnerId);
    if (!r || !isFinal(r.status)) throw new Error(`Runner ${runnerId} has no final result`);
    return r;
  };

  for (const p of input.pledges) {
    resultFor(p.runnerId);
    const { destination } = pledgeOutcome(p, input);
    if (!destination) throw new Error(`Pledge ${p.id} unresolved`);
    add({ participantId: p.participantId, runnerId: p.runnerId, source: 'pledge', destination, amountCents: p.amountCents }, p.id);
  }

  for (const runner of input.runners) {
    if (runner.selfStakeCents > 0) {
      const r = resultFor(runner.id);
      add({
        participantId: runner.participantId ?? null,
        runnerId: runner.id,
        source: 'self_stake',
        destination: selfStakeDestination(r.status),
        amountCents: runner.selfStakeCents,
      });
    }
  }
  return [...lines.values()];
}

export interface LiveTotals {
  unlockedCents: number;
  atStakeCents: number;
  toCharityCents: number;
  refundedCents: number;
  /** $ on the next uncleared rung (cutoff runners) — "unlocks at the next cut-off". */
  nextRungCents: number;
  nextRungId: string | null;
}

/** Totals for the live board while the race is in progress (or after). */
export function liveTotals(runner: Runner, input: Omit<SettlementInput, 'runners'> & { runners: Runner[] }): LiveTotals {
  const t: LiveTotals = { unlockedCents: 0, atStakeCents: 0, toCharityCents: 0, refundedCents: 0, nextRungCents: 0, nextRungId: null };
  const pledges = input.pledges.filter((p) => p.runnerId === runner.id);
  for (const p of pledges) {
    const { outcome, destination } = pledgeOutcome(p, input);
    if (outcome === 'cleared') t.unlockedCents += p.amountCents;
    else if (outcome === 'pending') t.atStakeCents += p.amountCents;
    else if (destination === 'charity') t.toCharityCents += p.amountCents;
    else t.refundedCents += p.amountCents;
  }
  const result = input.results.find((r) => r.runnerId === runner.id);
  if (runner.kind === 'cutoff' && (!result || !isFinal(result.status))) {
    const next = [...input.checkpoints].sort((a, b) => a.seq - b.seq).find((c) => !isCheckpointCleared(c, result));
    if (next) {
      t.nextRungId = next.id;
      t.nextRungCents = pledges.filter((p) => p.checkpointId === next.id).reduce((s, p) => s + p.amountCents, 0);
    }
  }
  return t;
}
