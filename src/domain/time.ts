/** Pure time helpers (no Intl dependency so they run anywhere). SGT = UTC+8, no DST. */
export const SGT_OFFSET_MS = 8 * 3600 * 1000;

export function formatHMS(totalSeconds: number): string {
  const s = Math.round(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/** "1:23:45" | "23:45" | "45" → seconds. null if invalid. */
export function parseHMS(input: string): number | null {
  const parts = input.trim().split(':');
  if (parts.length === 0 || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  const nums = parts.map(Number);
  while (nums.length < 3) nums.unshift(0);
  const [h, m, s] = nums;
  if (m >= 60 || s >= 60) return null;
  return h * 3600 + m * 60 + s;
}

/** Date (instant) for an 'HH:MM' SGT wall-clock time on the SGT calendar date of `onDay`. */
export function sgtTimeOnDay(onDay: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const sgt = new Date(onDay.getTime() + SGT_OFFSET_MS);
  const utcMidnightOfSgtDay = Date.UTC(sgt.getUTCFullYear(), sgt.getUTCMonth(), sgt.getUTCDate());
  return new Date(utcMidnightOfSgtDay + (h * 60 + m) * 60000 - SGT_OFFSET_MS);
}

/** 'YYYY-MM-DD' of an instant in SGT. */
export function sgtDateString(d: Date): string {
  return new Date(d.getTime() + SGT_OFFSET_MS).toISOString().slice(0, 10);
}

/** 'HH:MM' of an instant in SGT. */
export function sgtClock(d: Date): string {
  return new Date(d.getTime() + SGT_OFFSET_MS).toISOString().slice(11, 16);
}
