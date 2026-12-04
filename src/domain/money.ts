export const STEP_CENTS = 50;
export const DEFAULT_CAP_CENTS = 500;

export const isValidPledgeAmount = (cents: number) =>
  Number.isInteger(cents) && cents >= STEP_CENTS && cents % STEP_CENTS === 0;

export function formatSGD(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const c = abs % 100;
  return `${sign}$${dollars}${c ? '.' + String(c).padStart(2, '0') : ''}`;
}

/** Parse "2", "2.5", "$2.50" to cents. Returns null if not parseable. */
export function parseSGD(input: string): number | null {
  const m = input.trim().replace(/^\$/, '').match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}
