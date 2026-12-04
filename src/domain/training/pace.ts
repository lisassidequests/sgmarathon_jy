/** Pace helpers. Pace is seconds per km. */
export const KM_PER_MILE = 1.609344;

export function formatPace(secPerKm: number | null | undefined): string {
  if (secPerKm == null || !isFinite(secPerKm) || secPerKm <= 0) return '–';
  const s = Math.round(secPerKm);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}/km`;
}

/** Parses `9'15"/km`, `9'15''`, `9:15`, `9:15/km`, `14'53"/mi` (→ per km). */
export function parsePace(input: string): number | null {
  const t = input.trim().toLowerCase().replace(/[’′]/g, "'").replace(/[”″]/g, '"');
  const m = t.match(/^(\d{1,2})\s*['":]\s*(\d{1,2})\s*(?:"|'')?\s*(?:\/\s*(km|mi|mile))?$/);
  if (!m) return null;
  const sec = Number(m[1]) * 60 + Number(m[2]);
  if (Number(m[2]) >= 60) return null;
  return m[3] === 'mi' || m[3] === 'mile' ? Math.round(sec / KM_PER_MILE) : sec;
}

/** Parses `8.42KM`, `8.42 km`, `5.2 mi` → km. Bare numbers are km. */
export function parseDistanceKm(input: string): number | null {
  const m = input.trim().toLowerCase().replace(',', '.').match(/^(\d+(?:\.\d+)?)\s*(km|mi|miles?)?$/);
  if (!m) return null;
  const v = Number(m[1]);
  return m[2] && m[2].startsWith('mi') ? Math.round(v * KM_PER_MILE * 100) / 100 : v;
}

export interface TripleInput {
  distanceKm?: number | null;
  durationSeconds?: number | null;
  paceSeconds?: number | null;
}

/** Given any two of distance / duration / pace, compute the third. Returns null if fewer than two are given. */
export function fillThird(i: TripleInput): Required<{ [K in keyof TripleInput]: number }> | null {
  const d = i.distanceKm && i.distanceKm > 0 ? i.distanceKm : null;
  const t = i.durationSeconds && i.durationSeconds > 0 ? i.durationSeconds : null;
  const p = i.paceSeconds && i.paceSeconds > 0 ? i.paceSeconds : null;
  if (d && t) return { distanceKm: d, durationSeconds: t, paceSeconds: Math.round(t / d) };
  if (d && p) return { distanceKm: d, durationSeconds: Math.round(d * p), paceSeconds: p };
  if (t && p) return { distanceKm: Math.round((t / p) * 100) / 100, durationSeconds: t, paceSeconds: p };
  return null;
}
