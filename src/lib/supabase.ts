import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'jiayou-auth' },
  realtime: { params: { eventsPerSecond: 10 } },
});

export const DEFAULT_EVENT_CODE = (import.meta.env.VITE_EVENT_CODE as string) || '';

/** Turn a Postgres/RPC error into friendly text. */
export function errMsg(e: unknown): string {
  if (!e) return 'Something went wrong';
  const m = (e as { message?: string }).message ?? String(e);
  if (/row-level security/i.test(m)) return 'Not allowed';
  if (/check constraint.*amount/i.test(m)) return 'Amounts go in 50c steps';
  return m;
}
