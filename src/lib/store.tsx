import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import type {
  CheckpointRow, CheerRow, EventRow, ParticipantRow, PledgeRow, PredictionRow, ResultRow, RunnerRow, SplitRow, TimeGateRow, TrainingLogRow,
} from './rows';
import { toCheckpoint, toGate, toPledge, toResult, toRunner } from './rows';
import type { SettlementInput } from '../domain/settlement';

export interface EventData {
  event: EventRow;
  runners: RunnerRow[];
  checkpoints: CheckpointRow[];
  gates: TimeGateRow[];
  participants: ParticipantRow[];
  pledges: PledgeRow[];
  predictions: PredictionRow[];
  results: ResultRow[];
  splits: SplitRow[];
  cheers: CheerRow[];
  logs: TrainingLogRow[];
}

interface Store {
  booting: boolean;
  me: ParticipantRow | null;
  data: EventData | null;
  now: number;
  pledgesOpen: boolean;
  reload: () => Promise<void>;
  setMe: (p: ParticipantRow | null) => void;
  signOut: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);
const EVENT_KEY = 'jiayou-event-id';

async function fetchAll(eventId: string): Promise<EventData> {
  const q = <T,>(table: string, order?: string) => {
    let b = supabase.from(table).select('*').eq(table === 'events' ? 'id' : 'event_id', eventId);
    if (order) b = b.order(order);
    return b.then(({ data, error }) => {
      if (error) throw error;
      return (data ?? []) as T[];
    });
  };
  const [events, runners, checkpoints, gates, participants, pledges, predictions, results, splits, cheers, logs] = await Promise.all([
    q<EventRow>('events'),
    q<RunnerRow>('runners', 'sort_order'),
    q<CheckpointRow>('checkpoints', 'seq'),
    q<TimeGateRow>('time_gates', 'seq'),
    q<ParticipantRow>('participants', 'created_at'),
    q<PledgeRow>('pledges', 'created_at'),
    q<PredictionRow>('predictions'),
    q<ResultRow>('results'),
    q<SplitRow>('splits', 'recorded_at'),
    q<CheerRow>('cheers', 'created_at'),
    q<TrainingLogRow>('training_logs', 'run_date'),
  ]);
  if (!events[0]) throw new Error('Event not found');
  return { event: events[0], runners, checkpoints, gates, participants, pledges, predictions, results, splits, cheers, logs };
}

const TABLES = ['runners', 'checkpoints', 'time_gates', 'participants', 'pledges', 'predictions', 'results', 'splits', 'cheers', 'training_logs'];

export function StoreProvider({ children }: { children: ReactNode }) {
  const [booting, setBooting] = useState(true);
  const [me, setMeState] = useState<ParticipantRow | null>(null);
  const [data, setData] = useState<EventData | null>(null);
  const [now, setNow] = useState(Date.now());
  const timer = useRef<number | undefined>(undefined);

  const eventId = me?.event_id ?? null;

  const reload = useCallback(async () => {
    if (!eventId) return;
    const d = await fetchAll(eventId);
    setData(d);
    const fresh = d.participants.find((p) => p.id === me?.id);
    if (fresh) setMeState(fresh);
  }, [eventId, me?.id]);

  const setMe = useCallback((p: ParticipantRow | null) => {
    setMeState(p);
    if (p) localStorage.setItem(EVENT_KEY, p.event_id);
    else localStorage.removeItem(EVENT_KEY);
  }, []);

  // Boot: restore the anonymous session and find this device's participant.
  useEffect(() => {
    (async () => {
      try {
        const { data: s } = await supabase.auth.getSession();
        const uid = s.session?.user.id;
        if (uid) {
          const { data: rows } = await supabase.from('participants').select('*').eq('auth_user_id', uid);
          const preferred = localStorage.getItem(EVENT_KEY);
          const mine = (rows ?? []) as ParticipantRow[];
          const pick = mine.find((p) => p.event_id === preferred) ?? mine[0] ?? null;
          setMeState(pick);
        }
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  // Load + realtime for the event.
  useEffect(() => {
    if (!eventId) {
      setData(null);
      return;
    }
    reload().catch(console.error);
    const schedule = () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => reload().catch(console.error), 150);
    };
    const ch = supabase.channel(`event-${eventId}`);
    for (const table of TABLES) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `event_id=eq.${eventId}` }, schedule);
    }
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `id=eq.${eventId}` }, schedule);
    ch.subscribe();
    const onVis = () => document.visibilityState === 'visible' && schedule();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      supabase.removeChannel(ch);
      document.removeEventListener('visibilitychange', onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(t);
  }, []);

  const pledgesOpen = !!data && data.event.status === 'open' && !data.event.pledges_locked_at && now < new Date(data.event.flag_off_at).getTime();

  const signOut = useCallback(async () => {
    setMe(null);
    setData(null);
  }, [setMe]);

  const value = useMemo(() => ({ booting, me, data, now, pledgesOpen, reload, setMe, signOut }), [booting, me, data, now, pledgesOpen, reload, setMe, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider missing');
  return s;
}

/** The loaded event (only call inside screens rendered after data is ready). */
export function useData(): EventData {
  const { data } = useStore();
  if (!data) throw new Error('Event data not loaded');
  return data;
}

export function settlementInput(d: EventData): SettlementInput {
  return {
    runners: d.runners.map((r) => toRunner(r, d.participants)),
    checkpoints: d.checkpoints.map(toCheckpoint),
    timeGates: d.gates.map(toGate),
    pledges: d.pledges.map(toPledge),
    results: d.results.map(toResult),
  };
}

export const nameOf = (d: EventData, participantId: string | null) =>
  d.participants.find((p) => p.id === participantId)?.display_name ?? 'Someone';
