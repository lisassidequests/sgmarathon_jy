import { describe, expect, it } from 'vitest';
import { scorePredictions } from './predictions';

describe('scorePredictions', () => {
  it('cut-off runner: checkpoints first, then finish time', () => {
    const r = scorePredictions('cutoff', [
      { participantId: 'a', checkpointSeq: 4, finishSeconds: null },
      { participantId: 'b', checkpointSeq: 6, finishSeconds: 25000 },
      { participantId: 'c', checkpointSeq: 6, finishSeconds: 26000 },
    ], { runnerId: 'j', status: 'finished', lastClearedSeq: 6, finishSeconds: 25200 }, 6);
    expect(r.map((x) => x.participantId)).toEqual(['b', 'c', 'a']);
    expect(r[0].oracle).toBe(true);
    expect(r[1].oracle).toBe(false);
  });
  it('cut-off runner cut at CP4', () => {
    const r = scorePredictions('cutoff', [
      { participantId: 'a', checkpointSeq: 4, finishSeconds: null },
      { participantId: 'b', checkpointSeq: 6, finishSeconds: 25000 },
    ], { runnerId: 'j', status: 'cut', lastClearedSeq: 4, finishSeconds: null }, 6);
    expect(r[0].participantId).toBe('a');
  });
  it('time runner: closest finish; DNF has no oracle', () => {
    const fin = scorePredictions('time', [
      { participantId: 'a', checkpointSeq: null, finishSeconds: 16000 },
      { participantId: 'b', checkpointSeq: null, finishSeconds: 15500 },
    ], { runnerId: 'a', status: 'finished', lastClearedSeq: 0, finishSeconds: 15700 }, 6);
    expect(fin[0].participantId).toBe('b');
    const dnf = scorePredictions('time', [{ participantId: 'a', checkpointSeq: null, finishSeconds: 16000 }], { runnerId: 'a', status: 'cut', lastClearedSeq: 0, finishSeconds: null }, 6);
    expect(dnf[0].oracle).toBe(false);
  });
});
