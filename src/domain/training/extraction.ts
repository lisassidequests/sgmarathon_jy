// Shapes returned by the extract-training Edge Function, and the client-side merge of
// several screenshots of one workout (summary + splits + map) into a single session.
import type { Activity } from './model';

export interface ExtractedSplit {
  km: number | null;
  time_seconds: number | null;
  pace_seconds: number | null;
  hr: number | null;
}

export interface ExtractedSession {
  date: string | null; // YYYY-MM-DD
  start_time: string | null; // HH:MM
  activity: Activity | null;
  distance_km: number | null;
  duration_seconds: number | null;
  avg_pace_seconds: number | null;
  avg_hr: number | null;
  cadence: number | null;
  elevation_m: number | null;
  kcal: number | null;
  splits: ExtractedSplit[] | null;
}

export interface ImageExtraction {
  is_map: boolean;
  sessions: ExtractedSession[];
}

export const SCALAR_FIELDS = ['date', 'start_time', 'activity', 'distance_km', 'duration_seconds', 'avg_pace_seconds', 'avg_hr', 'cadence', 'elevation_m', 'kcal'] as const;
export type ScalarField = (typeof SCALAR_FIELDS)[number];

export interface MergeResult {
  /** One merged session per workout (or several if an image listed many sessions). */
  sessions: ExtractedSession[];
  /** For a merged single session: fields where images disagreed, with the distinct values. */
  conflicts: Partial<Record<ScalarField, (string | number)[]>>;
  /** Indexes of images that may be stored (never maps). */
  storableImageIndexes: number[];
}

export const emptySession = (): ExtractedSession => ({
  date: null, start_time: null, activity: null, distance_km: null, duration_seconds: null, avg_pace_seconds: null,
  avg_hr: null, cadence: null, elevation_m: null, kcal: null, splits: null,
});

const same = (a: unknown, b: unknown) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.011 : a === b);

/**
 * If every image describes at most one session, they are treated as screenshots of the SAME workout
 * and merged field by field (first non-null wins, disagreements reported as conflicts; longest split table wins).
 * If any image lists several sessions (e.g. a weekly list), all sessions are returned separately.
 */
export function mergeExtractions(images: ImageExtraction[]): MergeResult {
  const storableImageIndexes = images.map((im, i) => (im.is_map ? -1 : i)).filter((i) => i >= 0);
  if (images.some((im) => im.sessions.length > 1)) {
    return { sessions: images.flatMap((im) => im.sessions), conflicts: {}, storableImageIndexes };
  }
  const parts = images.flatMap((im) => im.sessions);
  const merged = emptySession();
  const conflicts: MergeResult['conflicts'] = {};
  for (const f of SCALAR_FIELDS) {
    const vals: (string | number)[] = [];
    for (const p of parts) {
      const v = p[f];
      if (v != null && !vals.some((x) => same(x, v))) vals.push(v as string | number);
    }
    if (vals.length) (merged as unknown as Record<string, unknown>)[f] = vals[0];
    if (vals.length > 1) conflicts[f] = vals;
  }
  merged.splits = parts.map((p) => p.splits ?? []).reduce((a, b) => (b.length > a.length ? b : a), [] as ExtractedSplit[]);
  if (!merged.splits.length) merged.splits = null;
  return { sessions: parts.length ? [merged] : [], conflicts, storableImageIndexes };
}
