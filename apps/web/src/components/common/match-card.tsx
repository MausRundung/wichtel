import { BellRinging } from '@phosphor-icons/react';
import type { Wishlist } from '@wichteln/shared';

export function MatchCard({
  name,
  wishlist,
  budgetLabel,
  onNudge,
  nudgedToday,
}: {
  name: string;
  wishlist: Wishlist;
  budgetLabel?: string;
  onNudge?: () => void;
  nudgedToday?: boolean;
}) {
  return (
    <section>
      <p className="text-xs uppercase tracking-[0.22em] text-faint">Du wichtelst</p>
      <div className="mt-2 flex items-start justify-between gap-4">
        <h2 className="text-[40px] font-medium leading-none tracking-tight text-accent-green">
          {name}
        </h2>
        {onNudge && (
          <button
            type="button"
            onClick={onNudge}
            title="Anonym erinnern"
            aria-label="Anonym erinnern"
            className="flex size-10 shrink-0 items-center justify-center rounded-xl text-accent-pink transition-colors hover:bg-accent"
          >
            <BellRinging size={20} weight="duotone" />
          </button>
        )}
      </div>
      {budgetLabel && <p className="mt-2 text-sm text-faint">{budgetLabel}</p>}

      <div className="mt-8">
        {wishlist.items.length > 0 ? (
          <ol className="space-y-2.5">
            {wishlist.items.map((item, index) => (
              <li key={`${item}-${index}`} className="flex gap-3 text-[15px] text-foreground">
                <span className="text-faint">{index + 1}</span>
                <span>{item}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-faint">
            {nudgedToday ? 'Erinnert.' : 'Noch keine Wünsche.'}
          </p>
        )}
      </div>
    </section>
  );
}
