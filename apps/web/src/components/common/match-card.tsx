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
      <p className="text-xs uppercase tracking-[0.22em] text-[#5b5b63]">Du wichtelst</p>
      <div className="mt-2 flex items-start justify-between gap-4">
        <h2 className="text-[40px] font-medium leading-none tracking-tight text-[#4faa34]">
          {name}
        </h2>
        {onNudge && (
          <button
            type="button"
            onClick={onNudge}
            title="Anonym erinnern"
            aria-label="Anonym erinnern"
            className="flex size-10 shrink-0 items-center justify-center rounded-xl text-[#de0078] transition-colors hover:bg-[#141416]"
          >
            <BellRinging size={20} weight="duotone" />
          </button>
        )}
      </div>
      {budgetLabel && <p className="mt-2 text-sm text-[#5b5b63]">{budgetLabel}</p>}

      <div className="mt-8">
        {wishlist.items.length > 0 ? (
          <ol className="space-y-2.5">
            {wishlist.items.map((item, index) => (
              <li key={`${item}-${index}`} className="flex gap-3 text-[15px] text-[#f4f4f5]">
                <span className="text-[#5b5b63]">{index + 1}</span>
                <span>{item}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-[#5b5b63]">
            {nudgedToday ? 'Erinnert.' : 'Noch keine Wünsche.'}
          </p>
        )}
      </div>
    </section>
  );
}
