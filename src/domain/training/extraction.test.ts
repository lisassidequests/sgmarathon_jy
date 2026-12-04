import { describe, expect, it } from 'vitest';
import { emptySession, mergeExtractions } from './extraction';

const s = (o: Partial<ReturnType<typeof emptySession>>) => ({ ...emptySession(), ...o });

describe('mergeExtractions', () => {
  it('merges summary + splits + map of one workout; maps never stored', () => {
    const r = mergeExtractions([
      { is_map: false, sessions: [s({ date: '2026-11-30', activity: 'walk', distance_km: 8.42, duration_seconds: 4680, avg_hr: 128 })] },
      { is_map: false, sessions: [s({ distance_km: 8.42, splits: [{ km: 1, time_seconds: 555, pace_seconds: 555, hr: 120 }] })] },
      { is_map: true, sessions: [s({ distance_km: 8.42 })] },
    ]);
    expect(r.sessions).toHaveLength(1);
    expect(r.sessions[0]).toMatchObject({ date: '2026-11-30', distance_km: 8.42, duration_seconds: 4680, avg_hr: 128 });
    expect(r.sessions[0].splits).toHaveLength(1);
    expect(r.conflicts).toEqual({});
    expect(r.storableImageIndexes).toEqual([0, 1]);
  });
  it('reports conflicts', () => {
    const r = mergeExtractions([
      { is_map: false, sessions: [s({ distance_km: 8.42 })] },
      { is_map: false, sessions: [s({ distance_km: 8.5 })] },
    ]);
    expect(r.conflicts.distance_km).toEqual([8.42, 8.5]);
  });
  it('a weekly list returns several sessions', () => {
    const r = mergeExtractions([{ is_map: false, sessions: [s({ date: '2026-11-01' }), s({ date: '2026-11-03' })] }]);
    expect(r.sessions).toHaveLength(2);
  });
  it('nothing readable → no sessions', () => {
    expect(mergeExtractions([{ is_map: false, sessions: [] }]).sessions).toHaveLength(0);
  });
});
