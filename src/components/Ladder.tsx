import { formatSGD } from '../domain/money';
import type { Rung } from '../lib/rungs';

export interface LadderRow extends Rung {
  totalCents: number;
  myCents: number;
  highlight?: boolean; // e.g. readiness prediction clears this rung
  isNext?: boolean;
}

/** One ladder for both runners. Rendered hardest at the top so it reads like a climb. */
export function Ladder({ rows, onPick, selectedId }: { rows: LadderRow[]; onPick?: (id: string) => void; selectedId?: string | null }) {
  const top = [...rows].reverse();
  return (
    <ol className="relative space-y-2">
      <div className="absolute bottom-4 left-[19px] top-4 w-1 rounded bg-orange-100" aria-hidden />
      {top.map((r) => (
        <li key={r.id}>
          <button
            type="button"
            disabled={!onPick}
            onClick={() => onPick?.(r.id)}
            className={`relative flex w-full items-center gap-3 rounded-xl p-2 text-left transition ${
              selectedId === r.id ? 'bg-red-50 ring-2 ring-red-400' : r.isNext ? 'bg-amber-50 ring-1 ring-amber-300' : 'hover:bg-orange-50'
            }`}
          >
            <span
              className={`z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ring-4 ring-white ${
                r.cleared ? 'bg-green-500 text-white' : r.highlight ? 'bg-sky-400 text-white' : 'bg-stone-200 text-stone-500'
              }`}
              style={{ marginLeft: 8 }}
            >
              {r.cleared ? '✓' : r.isFinish ? '🏁' : ''}
            </span>
            <span className="min-w-0 flex-1">
              <span className={`block truncate font-semibold ${r.cleared ? 'text-green-800' : 'text-stone-900'}`}>{r.label}</span>
              <span className="block truncate text-xs text-stone-500">{r.sub}</span>
            </span>
            <span className="text-right">
              <span className={`block font-bold tabular-nums ${r.cleared ? 'text-green-700' : 'text-stone-800'}`}>{formatSGD(r.totalCents)}</span>
              {r.myCents > 0 && <span className="block text-[11px] font-medium text-red-600">you {formatSGD(r.myCents)}</span>}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
