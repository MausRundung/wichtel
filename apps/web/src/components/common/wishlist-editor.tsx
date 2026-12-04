import { useRef, useState } from 'react';
import type { Wishlist } from '@wichteln/shared';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/api';

type Status = 'idle' | 'saving' | 'saved' | 'error';

function normalize(items: string[]): string[] {
  return items.map((item) => item.trim()).filter(Boolean).slice(0, 3);
}

export function WishlistEditor({
  initial,
  onSave,
}: {
  initial: Wishlist;
  onSave: (wishlist: Wishlist) => Promise<void>;
}) {
  const [items, setItems] = useState(() => {
    const cleaned = normalize(initial.items);
    return Array.from({ length: 3 }, (_, index) => cleaned[index] ?? '');
  });
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const saved = useRef(JSON.stringify(normalize(initial.items)));
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function update(index: number, value: string) {
    setItems((current) => current.map((item, i) => (i === index ? value : item)));
    setStatus('idle');
  }

  async function persist() {
    const cleaned = normalize(items);
    const serialized = JSON.stringify(cleaned);
    if (serialized === saved.current) return;

    setStatus('saving');
    setError(null);
    try {
      await onSave({ items: cleaned });
      saved.current = serialized;
      setStatus('saved');
      if (resetTimer.current) clearTimeout(resetTimer.current);
      resetTimer.current = setTimeout(() => setStatus('idle'), 1600);
    } catch (cause) {
      setStatus('error');
      setError(errorMessage(cause));
    }
  }

  const visibleCount = items.reduce(
    (count, item, index) => (item.trim() ? Math.max(count, index + 1) : count),
    Math.min(3, items.filter((item) => item.trim()).length + 1),
  );

  return (
    <div>
      <div className="space-y-2">
        {items.slice(0, visibleCount).map((item, index) => (
          <Input
            key={index}
            value={item}
            onChange={(event) => update(index, event.target.value)}
            onBlur={() => void persist()}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
            placeholder={`Wunsch ${index + 1}`}
            aria-label={`Wunsch ${index + 1}`}
            maxLength={200}
          />
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between text-xs">
        <span className={status === 'error' ? 'text-accent-pink' : 'text-accent-green'}>
          {status === 'saving'
            ? 'Speichert …'
            : status === 'saved'
              ? 'Gespeichert'
              : status === 'error'
                ? (error ?? 'Nicht gespeichert')
                : ''}
        </span>
      </div>
    </div>
  );
}
