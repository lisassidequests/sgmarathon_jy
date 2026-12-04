import { describe, expect, it } from 'vitest';
import { defaultLadder } from './gates';
import { computeSettlement, liveTotals, type SettlementLine } from './settlement';
import type { Checkpoint, Pledge, Result, ResultStatus, Runner, TimeGate } from './types';

const T = (h: number, m: number, s = 0) => h * 3600 + m * 60 + s;

const jasmine: Runner = { id: 'J', name: 'Jasmine', kind: 'cutoff', unreleasedDestination: 'charity', selfStakeCents: 1000, participantId: 'pJ' };
const aaron: Runner = { id: 'A', name: 'Aaron', kind: 'time', unreleasedDestination: 'charity', selfStakeCents: 0, participantId: 'pA' };
const checkpoints: Checkpoint[] = [1, 2, 3, 4, 5, 6].map((seq) => ({
  id: `cp${seq}`, seq, name: `CP${seq}`, km: seq * 7, nominalCutoff: null, isFinish: seq === 6,
}));
const timeGates: TimeGate[] = defaultLadder().map((g, i) => ({ ...g, id: `g${i}`, runnerId: 'A', seq: i }));
// g0 Finish, g1 5:30, g2 5:00, g3 4:45, g4 4:30, g5 4:15, g6 4:00, g7 3:45

let n = 0;
const mp = (who: string, cp: number, cents: number): Pledge => ({
  id: `p${n++}`, runnerId: 'J', participantId: who, kind: 'milestone', amountCents: cents, checkpointId: `cp${cp}`, timeGateId: null,
});
const gp = (who: string, g: number, cents: number): Pledge => ({
  id: `p${n++}`, runnerId: 'A', participantId: who, kind: 'time_gate', amountCents: cents, checkpointId: null, timeGateId: `g${g}`,
});

// Bob: $1 on every Jasmine CP 1..5 ($5). Cat: $2 CP4, $3 CP6. Bob on Aaron: $1 g0, $1 g2, $1.50 g4, $1.50 g5.
const jPledges = [1, 2, 3, 4, 5].map((cp) => mp('bob', cp, 100)).concat([mp('cat', 4, 200), mp('cat', 6, 300)]);
const aPledges = [gp('bob', 0, 100), gp('bob', 2, 100), gp('bob', 4, 150), gp('bob', 5, 150), gp('cat', 7, 500)];
const pledges = [...jPledges, ...aPledges];

const res = (runnerId: string, status: ResultStatus, lastClearedSeq = 0, finishSeconds: number | null = null): Result => ({
  runnerId, status, lastClearedSeq, finishSeconds,
});

function total(lines: SettlementLine[], f: Partial<SettlementLine>) {
  return lines
    .filter((l) => Object.entries(f).every(([k, v]) => (l as unknown as Record<string, unknown>)[k] === v))
    .reduce((s, l) => s + l.amountCents, 0);
}

function settle(jr: Result, ar: Result, ps = pledges) {
  const lines = computeSettlement({ runners: [jasmine, aaron], checkpoints, timeGates, pledges: ps, results: [jr, ar] });
  // Invariant (acceptance #5): per pledger, lines sum to what they pledged.
  for (const who of new Set(ps.map((p) => p.participantId))) {
    const pledged = ps.filter((p) => p.participantId === who).reduce((s, p) => s + p.amountCents, 0);
    expect(total(lines, { participantId: who, source: 'pledge' })).toBe(pledged);
  }
  // Principle 1: nobody gets back more than they put in — no line ever pays a pledger beyond a refund of their own pledge.
  for (const l of lines) expect(l.amountCents).toBeGreaterThan(0);
  return lines;
}

const aaronFinish = res('A', 'finished', 0, T(4, 22, 10));

describe('Jasmine (checkpoints)', () => {
  it('finish: everything → runner, self-stake returned', () => {
    const l = settle(res('J', 'finished', 6, T(7, 0)), aaronFinish);
    expect(total(l, { runnerId: 'J', source: 'pledge', destination: 'runner' })).toBe(1000);
    expect(total(l, { runnerId: 'J', destination: 'charity' })).toBe(0);
    expect(total(l, { runnerId: 'J', source: 'self_stake', destination: 'runner' })).toBe(1000);
  });

  for (const cut of [0, 1, 2, 3, 4, 5]) {
    it(`cut after CP${cut}`, () => {
      const l = settle(res('J', 'cut', cut), aaronFinish);
      const cleared = jPledges.filter((p) => Number(p.checkpointId!.slice(2)) <= cut).reduce((s, p) => s + p.amountCents, 0);
      expect(total(l, { runnerId: 'J', source: 'pledge', destination: 'runner' })).toBe(cleared);
      expect(total(l, { runnerId: 'J', source: 'pledge', destination: 'charity' })).toBe(1000 - cleared);
      expect(total(l, { runnerId: 'J', source: 'self_stake', destination: 'charity' })).toBe(1000);
    });
  }

  it('DNS: all to charity, self-stake to charity', () => {
    const l = settle(res('J', 'dns'), aaronFinish);
    expect(total(l, { runnerId: 'J', source: 'pledge', destination: 'charity' })).toBe(1000);
    expect(total(l, { runnerId: 'J', source: 'self_stake', destination: 'charity' })).toBe(1000);
  });

  it('medical withdrawal after CP3: cleared → runner, rest refunded, stake refunded', () => {
    const l = settle(res('J', 'medical', 3), aaronFinish);
    expect(total(l, { runnerId: 'J', source: 'pledge', destination: 'runner' })).toBe(300);
    expect(total(l, { runnerId: 'J', source: 'pledge', destination: 'refund' })).toBe(700);
    expect(total(l, { runnerId: 'J', destination: 'charity' })).toBe(0);
    expect(total(l, { runnerId: 'J', source: 'self_stake', destination: 'refund' })).toBe(1000);
  });

  it('race cancelled after CP2: cleared → runner, rest refunded', () => {
    const l = settle(res('J', 'cancelled', 2), res('A', 'cancelled'));
    expect(total(l, { runnerId: 'J', source: 'pledge', destination: 'runner' })).toBe(200);
    expect(total(l, { runnerId: 'J', source: 'pledge', destination: 'refund' })).toBe(800);
    expect(total(l, { destination: 'charity' })).toBe(0);
    expect(total(l, { runnerId: 'A', destination: 'refund' })).toBe(1000);
  });

  it('refund destination: uncleared goes back to pledger', () => {
    const lines = computeSettlement({
      runners: [{ ...jasmine, unreleasedDestination: 'refund' }, aaron], checkpoints, timeGates, pledges, results: [res('J', 'cut', 2), aaronFinish],
    });
    expect(total(lines, { runnerId: 'J', source: 'pledge', destination: 'refund' })).toBe(800);
    expect(total(lines, { runnerId: 'J', source: 'pledge', destination: 'charity' })).toBe(0);
  });
});

describe('Aaron (time gates)', () => {
  const jFin = res('J', 'finished', 6, T(7, 0));
  it('finishes between gates (4:22:10): Finish, 5:00, 4:30 cleared; 4:15 and 3:45 to charity', () => {
    const l = settle(jFin, aaronFinish);
    expect(total(l, { runnerId: 'A', destination: 'runner' })).toBe(350);
    expect(total(l, { runnerId: 'A', destination: 'charity' })).toBe(650);
  });
  it('exactly 4:30:00 does not clear Sub-4:30', () => {
    const l = settle(jFin, res('A', 'finished', 0, T(4, 30)));
    expect(total(l, { participantId: 'bob', runnerId: 'A', destination: 'runner' })).toBe(200);
  });
  it('exactly 4:29:59 clears Sub-4:30', () => {
    const l = settle(jFin, res('A', 'finished', 0, T(4, 29, 59)));
    expect(total(l, { participantId: 'bob', runnerId: 'A', destination: 'runner' })).toBe(350);
  });
  it('slow finish (6:10): only the Finish gate clears', () => {
    const l = settle(jFin, res('A', 'finished', 0, T(6, 10)));
    expect(total(l, { runnerId: 'A', destination: 'runner' })).toBe(100);
  });
  it('faster than every gate: everything → runner', () => {
    const l = settle(jFin, res('A', 'finished', 0, T(3, 30)));
    expect(total(l, { runnerId: 'A', destination: 'runner' })).toBe(1000);
  });
  it('DNF: nothing clears, all to charity', () => {
    const l = settle(jFin, res('A', 'cut'));
    expect(total(l, { runnerId: 'A', destination: 'charity' })).toBe(1000);
  });
  it('DNS: all to charity', () => {
    const l = settle(jFin, res('A', 'dns'));
    expect(total(l, { runnerId: 'A', destination: 'charity' })).toBe(1000);
  });
  it('medical: all refunded', () => {
    const l = settle(jFin, res('A', 'medical'));
    expect(total(l, { runnerId: 'A', destination: 'refund' })).toBe(1000);
  });
});

describe('guards and live totals', () => {
  it('throws when a result is not final', () => {
    expect(() => computeSettlement({ runners: [jasmine, aaron], checkpoints, timeGates, pledges, results: [res('J', 'running', 2), aaronFinish] })).toThrow();
  });
  it('jiayou always → runner', () => {
    const j: Pledge = { id: 'jy', runnerId: 'J', participantId: 'dan', kind: 'jiayou', amountCents: 200, checkpointId: null, timeGateId: null };
    const l = settle(res('J', 'dns'), aaronFinish, [...pledges, j]);
    expect(total(l, { participantId: 'dan', destination: 'runner' })).toBe(200);
  });
  it('live totals mid-race', () => {
    const t = liveTotals(jasmine, { runners: [jasmine, aaron], checkpoints, timeGates, pledges, results: [res('J', 'running', 3)] });
    expect(t.unlockedCents).toBe(300);
    expect(t.atStakeCents).toBe(700);
    expect(t.nextRungId).toBe('cp4');
    expect(t.nextRungCents).toBe(300);
  });
});
