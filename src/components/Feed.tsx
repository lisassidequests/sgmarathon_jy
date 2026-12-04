import { relTime } from '../lib/format';
import type { FeedItem } from '../lib/feed';

export function Feed({ items, empty = 'Nothing yet. Be the first!' }: { items: FeedItem[]; empty?: string }) {
  if (!items.length) return <p className="py-4 text-center text-sm text-stone-500">{empty}</p>;
  return (
    <ul className="divide-y divide-orange-50">
      {items.map((i) => (
        <li key={i.id} className="flex gap-3 py-2.5">
          <span className="text-xl" aria-hidden>{i.icon}</span>
          <div className="min-w-0 flex-1">
            <p className="text-sm text-stone-800">{i.text}</p>
            <p className="text-xs text-stone-400">{relTime(i.at)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
