import { describe, expect, it } from 'vitest';
import { defaultLadder } from '../gates';
import type { TrainingLog } from './model';
import { weekStart } from './model';
import { fillThird, formatPace, parseDistanceKm, parsePace } from './pace';
import { cutoffReadiness, neededPace, rag, resolveStart, timeReadiness } from './readiness';
import { predictMarathon, riegel } from './riegel';
import { runnerTrainingStats } from './runnerTrainingStats';
import { describeSession, sessionStats } from './sessionStats';

const flagOff = new Date('2026-12-06T04:30:00+08:00');
let id = 0;
const log = (runDate: string, km: number, sec: number, extra: Partial<TrainingLog> = {}): TrainingLog => ({
  id: `l${id++}`, runDate, distanceKm: km, durationSeconds: sec, ...extra,
});

describe('pace parsing (Apple Fitness formats)', () => {
  it("parses 9'15\"/km", () => expect(parsePace(`9'15"/km`)).toBe(555));
  it('parses 9:15', () => expect(parsePace('9:15')).toBe(555));
  it('converts per-mile pace', () => expect(parsePace(`14'53"/mi`)).toBe(555));
  it('parses 8.42KM', () => expect(parseDistanceKm('8.42KM')).toBe(8.42));
  it('converts miles', () => expect(parseDistanceKm('5 mi')).toBe(8.05));
  it('formats pace', () => expect(formatPace(673.3)).toBe('11:13/km'));
});

describe('fillThird', () => {
  it('distance + duration → pace', () => expect(fillThird({ distanceKm: 10, durationSeconds: 3600 })).toEqual({ distanceKm: 10, durationSeconds: 3600, paceSeconds: 360 }));
  it('distance + pace → duration', () => expect(fillThird({ distanceKm: 8, paceSeconds: 555 })!.durationSeconds).toBe(4440));
  it('duration + pace → distance', () => expect(fillThird({ durationSeconds: 3600, paceSeconds: 360 })!.distanceKm).toBe(10));
  it('one value → null', () => expect(fillThird({ distanceKm: 5 })).toBeNull());
});

describe('Riegel (hand-worked)', () => {
  // 10 km in 1:00:00 → 3600 × 4.2195^1.06 = 16,561 s (4:36:01); ×1.05 heat = 17,389 s (4:49:49)
  it('10 km in 60 min', () => {
    expect(Math.round(riegel(3600, 10))).toBe(16561);
    expect(Math.round(predictMarathon(3600, 10))).toBe(17389);
  });
  // 2:00 half → 7200 × 2^1.06 = 15,012 s; ×1.05 = 15,762 s (4:22:42)
  it('2:00 half', () => expect(Math.round(predictMarathon(7200, 21.0975))).toBe(15762));

  it('time readiness uses best effort ≥10 km and highlights gates', () => {
    const gates = defaultLadder().map((g, i) => ({ ...g, id: `g${i}` }));
    const r = timeReadiness({
      logs: [log('2026-11-01', 10, 3600), log('2026-11-08', 15, 6000), log('2026-11-10', 5, 1200)],
      gates, halfSeconds: null, asOf: '2026-12-04',
    });
    // 10k@60 → 17389; 15k@100min → 6000×(2.813)^1.06×1.05 ≈ 18,705 — the 10k is the better predictor
    expect(r.predictedSeconds).toBe(17389);
    expect(r.clearedGateIds).toEqual(['g0', 'g1', 'g2']); // Finish, Sub-5:30, Sub-5:00
  });
  it('falls back to the half', () => {
    const r = timeReadiness({ logs: [], gates: [], halfSeconds: 7200, asOf: '2026-12-04' });
    expect(r.predictedSeconds).toBe(15762);
    expect(r.basis).toMatch(/half/);
  });
});

describe('cut-off readiness (hand-worked)', () => {
  // Start 4:30, Meadows cut-off 11:05 → 6h35m = 23,700 s / 35.2 km = 673.3 s/km (11:13/km)
  it('needed pace to Meadows from a 4:30 start', () => {
    expect(Math.round(neededPace(flagOff, '11:05', flagOff, 35.2))).toBe(673);
  });
  // West Coast U-turn 6:49 → 2h19m = 8,340 s / 9.46 km = 881.6 s/km (14:42/km)
  it('needed pace to WCH U-turn', () => {
    expect(Math.round(neededPace(flagOff, '06:49', flagOff, 9.46))).toBe(882);
  });
  it('RAG thresholds', () => {
    expect(rag(600, 673)).toBe('green');
    expect(rag(670, 673)).toBe('amber');
    expect(rag(720, 673)).toBe('red');
    expect(rag(null, 673)).toBe('unknown');
  });
  it('start falls back to flag-off (provisional), then pen, then override', () => {
    expect(resolveStart({ flagOffAt: flagOff, penStartTimes: {} }, { startPen: 'F', expectedStartAt: null }).provisional).toBe(true);
    const pen = resolveStart({ flagOffAt: flagOff, penStartTimes: { F: '05:15' } }, { startPen: 'F', expectedStartAt: null });
    expect(pen.startAt.toISOString()).toBe('2026-12-05T21:15:00.000Z');
    expect(pen.source).toBe('pen');
    const ov = new Date('2026-12-06T05:21:00+08:00');
    expect(resolveStart({ flagOffAt: flagOff, penStartTimes: { F: '05:15' } }, { startPen: 'F', expectedStartAt: ov }).startAt).toBe(ov);
  });
  it('sustained walking pace uses recent ≥5 km walks', () => {
    const r = cutoffReadiness({
      logs: [
        log('2026-11-20', 10, 5550, { activity: 'walk' }), // 9:15
        log('2026-11-27', 15, 8400, { activity: 'walk' }), // 9:20
        log('2026-11-29', 3, 1500, { activity: 'walk' }), // short, ignored
        log('2026-12-01', 12, 6720, { activity: 'walk' }), // 9:20
      ],
      checkpoints: [{ id: 'cp4', name: 'Meadows', km: 35.2, nominalCutoff: '11:05' }, { id: 'f', name: 'Finish', km: 42.195, nominalCutoff: null }],
      raceDay: flagOff,
      start: resolveStart({ flagOffAt: flagOff, penStartTimes: {} }, { startPen: 'F', expectedStartAt: null }),
      asOf: '2026-12-04',
    });
    expect(r.sustainedPaceSeconds).toBe(560);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].status).toBe('green');
    expect(r.provisional).toBe(true);
    expect(r.longestKm).toBe(15);
  });
});

describe('session and runner stats', () => {
  const logs = [
    log('2026-11-02', 5, 1800),
    log('2026-11-04', 8, 2960),
    log('2026-11-09', 10, 3500, { startTime: '05:40' }),
    log('2026-11-11', 6, 2100),
    log('2026-11-16', 14, 5000),
    log('2026-11-18', 7, 2450),
    log('2026-11-23', 30, 11700),
    log('2026-11-25', 8, 2800),
    log('2026-12-02', 5, 1700),
  ];
  it('compares with usual and flags records', () => {
    const s = sessionStats(logs[2], logs);
    expect(s.records).toContain('longest_distance');
    expect(s.records).toContain('fastest_pace_5k_plus');
    expect(s.secPerKmFasterThanUsual).toBeGreaterThan(0);
    expect(describeSession(s)).toContain('Longest session yet 🔥');
  });
  it('ranks distance', () => {
    expect(sessionStats(logs[4], logs).distanceRank).toBe(1);
    expect(sessionStats(logs[7], logs).distanceRank).toBe(4);
  });
  it('runner totals, streak, badges', () => {
    const r = runnerTrainingStats(logs, { today: '2026-12-04', raceDate: '2026-12-06' });
    expect(r.sessions).toBe(9);
    expect(r.totalKm).toBe(93);
    expect(r.longestKm).toBe(30);
    expect(r.weekly).toHaveLength(8);
    expect(r.weekly[7].weekStart).toBe(weekStart('2026-12-04'));
    expect(r.streakWeeks).toBe(4); // weeks of 2 Nov, 9, 16, 23 each have 2; this week has 1
    const ids = r.badges.map((b) => b.id);
    expect(ids).toEqual(expect.arrayContaining(['first_steps', 'long_haul', 'consistency', 'speedster', 'early_bird', 'tapering']));
    expect(ids).not.toContain('night_owl');
  });
});
