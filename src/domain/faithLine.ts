import { STEP_CENTS } from './money';

/**
 * Spread `totalCents` over rungs in 50c units.
 * `rungIds` must be ordered nearest/easiest first, furthest/hardest last.
 * Equal share per rung; leftover units go one each to the furthest rungs first.
 * If there are fewer units than rungs, only the furthest rungs get 50c each.
 */
export function spreadFaithLine(totalCents: number, rungIds: string[]): { rungId: string; amountCents: number }[] {
  if (totalCents % STEP_CENTS !== 0 || totalCents <= 0) throw new Error('Amount must be a positive multiple of 50c');
  const n = rungIds.length;
  if (n === 0) return [];
  const units = totalCents / STEP_CENTS;
  const base = Math.floor(units / n);
  const leftover = units % n;
  return rungIds
    .map((rungId, i) => {
      const extra = i >= n - leftover ? 1 : 0;
      return { rungId, amountCents: (base + extra) * STEP_CENTS };
    })
    .filter((r) => r.amountCents > 0);
}
