import { useRef, type ReactNode, type TouchEvent } from 'react';
import { CaretLeft } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import { ThemeToggle } from './theme';

export function Wizard({
  index,
  onIndexChange,
  onNext,
  steps,
  footer,
  canGoNext = true,
  className,
}: {
  index: number;
  onIndexChange: (index: number) => void;
  onNext?: () => void;
  steps: ReactNode[];
  footer: ReactNode;
  canGoNext?: boolean;
  className?: string;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);

  function onTouchStart(event: TouchEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
      start.current = null;
      return;
    }
    const touch = event.touches[0];
    if (!touch) return;
    start.current = { x: touch.clientX, y: touch.clientY };
  }

  function onTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const from = start.current;
    start.current = null;
    if (!from) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - from.x;
    const dy = touch.clientY - from.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (dx < 0 && canGoNext && index < steps.length - 1) {
      if (onNext) onNext();
      else onIndexChange(index + 1);
    } else if (dx > 0 && index > 0) {
      onIndexChange(index - 1);
    }
  }

  return (
    <div className={cn('fixed inset-0 z-10 overflow-y-auto bg-background', className)}>
      <div className="flex min-h-dvh flex-col">
        <div className="h-0.5 w-full shrink-0 bg-border/60">
          <div
            className="h-full bg-accent-blue transition-all duration-300 ease-out"
            style={{ width: `${((index + 1) / steps.length) * 100}%` }}
          />
        </div>

        <div className="relative flex-1">
          <div className="relative mx-auto flex min-h-full w-full max-w-md flex-col">
            {index > 0 && (
              <button
                type="button"
                aria-label="Zurück"
                onClick={() => onIndexChange(index - 1)}
                className="absolute left-2 top-2 z-20 flex size-11 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <CaretLeft size={20} weight="duotone" />
              </button>
            )}
            <ThemeToggle className="absolute right-2 top-2 z-20 size-11" />

            <div className="min-h-full overflow-x-clip">
              <div
                className="flex min-h-full transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{ transform: `translateX(-${index * 100}%)` }}
                onTouchStart={onTouchStart}
                onTouchEnd={onTouchEnd}
              >
                {steps.map((step, stepIndex) => (
                  <section
                    key={stepIndex}
                    className={cn(
                      'flex w-full shrink-0 flex-col px-6 pb-4 pt-16',
                      stepIndex === index
                        ? 'min-h-full'
                        : 'pointer-events-none h-0 overflow-hidden',
                    )}
                    style={
                      stepIndex === index
                        ? { minHeight: 'calc(100dvh - 7rem - env(safe-area-inset-bottom))' }
                        : undefined
                    }
                    aria-hidden={stepIndex !== index}
                  >
                    {step}
                  </section>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="sticky bottom-0 z-20 bg-background px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3">
          <div className="mx-auto w-full max-w-md">{footer}</div>
        </div>
      </div>
    </div>
  );
}
