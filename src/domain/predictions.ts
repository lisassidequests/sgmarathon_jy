import type { Result } from './types';

export interface PredictionInput {
  participantId: string;
  /** Cut-off runner: seq of the last checkpoint predicted to be cleared (finish seq = finished). */
  checkpointSeq: number | null;
  finishSeconds: number | null;
}

export interface ScoredPrediction extends PredictionInput {
  /** Lower is better: [checkpoints off, seconds off]. */
  score: [number, number];
  oracle: boolean;
}

/**
 * Cut-off runners: ranked by checkpoints off first, then by finish-time gap (when both predicted and actual finished).
 * Time runners: ranked by finish-time gap; no ranking if the runner didn't finish.
 */
export function scorePredictions(kind: 'cutoff' | 'time', preds: PredictionInput[], result: Result, finishSeq: number): ScoredPrediction[] {
  const finished = result.status === 'finished';
  const actualSeq = finished ? finishSeq : result.lastClearedSeq;
  const scored = preds
    .map((p) => {
      let score: [number, number];
      if (kind === 'cutoff') {
        const seqOff = Math.abs((p.checkpointSeq ?? 0) - actualSeq);
        const timeOff = finished && p.checkpointSeq === finishSeq && p.finishSeconds && result.finishSeconds ? Math.abs(p.finishSeconds - result.finishSeconds) : seqOff === 0 && finished ? 86400 : 0;
        score = [seqOff, timeOff];
      } else {
        score = [0, finished && p.finishSeconds && result.finishSeconds ? Math.abs(p.finishSeconds - result.finishSeconds) : Infinity];
      }
      return { ...p, score, oracle: false };
    })
    .sort((a, b) => a.score[0] - b.score[0] || a.score[1] - b.score[1]);
  if (scored.length && isFinite(scored[0].score[1])) {
    const best = scored[0].score;
    for (const s of scored) s.oracle = s.score[0] === best[0] && s.score[1] === best[1];
  }
  return scored;
}
