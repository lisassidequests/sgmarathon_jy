import { describe, expect, it } from 'vitest';
import { defaultLadder, generateAroundPb, generateFromHalf, isCheckpointCleared, isGateCleared, sortGatesEasiestFirst } from './gates';
import type { Result } from './types';

const fin = (s: number): Result => ({ runnerId: 'a', status: 'finished', lastClearedSeq: 0, finishSeconds: s });
const T = (h: number, m: number, s = 0) => h * 3600 + m * 60 + s;

describe('time gates', () => {
  const sub430 = { isFinishGate: false, targetSeconds: T(4, 29, 59) };
  it('4:30:00 does not clear Sub-4:30', () => expect(isGateCleared(sub430, fin(T(4, 30)))).toBe(false));
  it('4:29:59 clears Sub-4:30', () => expect(isGateCleared(sub430, fin(T(4, 29, 59)))).toBe(true));
  it('Finish gate cleared by any official finish', () =>
    expect(isGateCleared({ isFinishGate: true, targetSeconds: null }, fin(T(7, 0)))).toBe(true));
  it('DNF clears nothing', () =>
    expect(isGateCleared({ isFinishGate: true, targetSeconds: null }, { runnerId: 'a', status: 'cut', lastClearedSeq: 0, finishSeconds: null })).toBe(false));

  it('default ladder', () => {
    const l = defaultLadder();
    expect(l.map((g) => g.label)).toEqual(['Finish', 'Sub-5:30', 'Sub-5:00', 'Sub-4:45', 'Sub-4:30', 'Sub-4:15', 'Sub-4:00', 'Sub-3:45']);
    expect(l[4].targetSeconds).toBe(T(4, 29, 59));
  });
  it('generate from a 2:00 half', () => {
    const l = generateFromHalf(T(2, 0));
    expect(l.map((g) => g.label)).toEqual(['Finish', 'Sub-4:55', 'Sub-4:40', 'Sub-4:25', 'Sub-4:15', 'Sub-4:05']);
    expect(l[3].targetSeconds).toBe(T(4, 24, 59));
  });
  it('generate around PB adds a PB gate that must be strictly beaten', () => {
    const l = generateAroundPb(T(4, 12, 30));
    const pb = l.find((g) => g.isPbGate)!;
    expect(pb.targetSeconds).toBe(T(4, 12, 29));
    expect(l).toHaveLength(8);
    expect(l.map((g) => g.label)).toContain('Sub-4:43');
  });
  it('sorts easiest first', () => {
    const s = sortGatesEasiestFirst([...defaultLadder()].reverse());
    expect(s[0].isFinishGate).toBe(true);
    expect(s[1].label).toBe('Sub-5:30');
  });
});

describe('checkpoints', () => {
  it('cleared by seq', () => {
    const r: Result = { runnerId: 'j', status: 'running', lastClearedSeq: 3, finishSeconds: null };
    expect(isCheckpointCleared({ seq: 3 }, r)).toBe(true);
    expect(isCheckpointCleared({ seq: 4 }, r)).toBe(false);
  });
  it('finished clears all', () => {
    expect(isCheckpointCleared({ seq: 6 }, { runnerId: 'j', status: 'finished', lastClearedSeq: 5, finishSeconds: 1 })).toBe(true);
  });
});
