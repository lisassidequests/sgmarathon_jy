import { describe, expect, it } from 'vitest';
import { spreadFaithLine } from './faithLine';

describe('spreadFaithLine', () => {
  it('$5 over 6 rungs → $1 on the 4 furthest, $0.50 on the 2 nearest', () => {
    const r = spreadFaithLine(500, ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']);
    expect(r.map((x) => x.amountCents)).toEqual([50, 50, 100, 100, 100, 100]);
  });
  it('even split', () => {
    expect(spreadFaithLine(300, ['a', 'b', 'c']).map((x) => x.amountCents)).toEqual([100, 100, 100]);
  });
  it('too small: only furthest rungs get 50c', () => {
    expect(spreadFaithLine(100, ['a', 'b', 'c', 'd'])).toEqual([
      { rungId: 'c', amountCents: 50 },
      { rungId: 'd', amountCents: 50 },
    ]);
  });
  it('total is preserved', () => {
    const r = spreadFaithLine(450, ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    expect(r.reduce((s, x) => s + x.amountCents, 0)).toBe(450);
  });
  it('rejects non-50c amounts', () => {
    expect(() => spreadFaithLine(120, ['a'])).toThrow();
  });
});
