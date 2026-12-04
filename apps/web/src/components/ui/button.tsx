import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border text-sm font-medium outline-none transition-all disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 focus-visible:ring-2 focus-visible:ring-accent-blue/40",
  {
    variants: {
      variant: {
        default:
          'border-border bg-primary text-primary-foreground hover:bg-primary-hover active:scale-[0.99]',
        destructive:
          'border-destructive/25 bg-card text-destructive hover:bg-destructive/10',
        outline:
          'border-border bg-transparent text-foreground hover:bg-card',
        secondary:
          'border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground',
        ghost:
          'border-transparent bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground',
        link: 'border-transparent bg-transparent text-accent-blue underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-12 px-5',
        sm: 'h-9 rounded-lg px-3 text-[13px]',
        lg: 'h-12 px-6',
        icon: 'size-10 rounded-xl p-0',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

type Tone = 'default' | 'destructive';

function ConstellationContent({
  size,
  tone,
  children,
}: {
  size: 'default' | 'sm' | 'lg';
  tone: Tone;
  children: React.ReactNode;
}) {
  const count = size === 'sm' ? 8 : 12;
  const dots = React.useRef<Array<HTMLSpanElement | null>>([]);
  const row = React.useRef<HTMLSpanElement>(null);
  const timers = React.useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const cascading = React.useRef(false);
  const [ignited, setIgnited] = React.useState(false);

  const glow =
    tone === 'destructive'
      ? { color: 'var(--glow-dot-pink)', shadow: 'var(--glow-dot-pink-shadow)' }
      : { color: 'var(--glow-dot)', shadow: 'var(--glow-dot-shadow)' };

  function paint(dot: HTMLSpanElement | null, on: boolean) {
    if (!dot) return;
    dot.style.transform = on ? 'scale(2)' : '';
    dot.style.backgroundColor = on ? glow.color : '';
    dot.style.boxShadow = on ? glow.shadow : '';
  }

  function clear() {
    dots.current.forEach((dot) => paint(dot, false));
  }

  function onMove(event: React.MouseEvent<HTMLSpanElement>) {
    if (cascading.current) return;
    const rowEl = row.current;
    if (!rowEl) return;
    const rect = rowEl.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / Math.max(1, rect.width);
    const index = Math.round(ratio * (count - 1));
    dots.current.forEach((dot, i) => paint(dot, Math.abs(i - index) <= 1));
  }

  function onLeave() {
    if (!cascading.current) clear();
  }

  function ignite() {
    if (cascading.current) return;
    cascading.current = true;
    setIgnited(true);
    for (let i = 0; i < count; i += 1) {
      timers.current.push(setTimeout(() => paint(dots.current[i], true), i * 28));
      timers.current.push(setTimeout(() => paint(dots.current[i], false), 420 + i * 28));
    }
    timers.current.push(
      setTimeout(() => {
        cascading.current = false;
        setIgnited(false);
        timers.current = [];
      }, 420 + count * 28),
    );
  }

  React.useEffect(
    () => () => {
      timers.current.forEach((timer) => clearTimeout(timer));
    },
    [],
  );

  return (
    <span
      className={cn(
        'group/constellation flex w-full select-none flex-col items-center',
        size === 'sm' ? 'gap-2 px-2 py-2' : 'gap-4 px-2 py-3.5',
      )}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      onClick={ignite}
    >
      <span
        className={cn(
          'inline-flex items-center gap-2 font-normal tracking-[0.08em] transition-[color,text-shadow] duration-300',
          size === 'sm' ? 'text-[13px]' : 'text-[1.05rem]',
          tone === 'destructive'
            ? 'text-accent-pink group-hover/constellation:text-accent-pink-bright group-hover/constellation:[text-shadow:0_0_18px_var(--glow-text-pink)]'
            : 'text-foreground/80 group-hover/constellation:text-foreground group-hover/constellation:[text-shadow:0_0_18px_var(--glow-text)]',
          ignited &&
            (tone === 'destructive'
              ? 'text-accent-pink-bright [text-shadow:0_0_18px_var(--glow-text-pink)]'
              : 'text-foreground [text-shadow:0_0_18px_var(--glow-text)]'),
        )}
      >
        {children}
      </span>
      <span
        ref={row}
        aria-hidden="true"
        className="flex w-full items-center justify-between"
      >
        {Array.from({ length: count }, (_, index) => (
          <span
            key={index}
            ref={(node) => {
              dots.current[index] = node;
            }}
            className={cn(
              'size-[3px] rounded-full transition-[transform,background-color,box-shadow] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]',
              tone === 'destructive' ? 'bg-accent-pink/20' : 'bg-foreground/15',
            )}
          />
        ))}
      </span>
    </span>
  );
}

const constellationClass =
  'h-auto flex-col gap-0 rounded-xl border-0 bg-transparent p-0 hover:bg-transparent focus-visible:outline focus-visible:outline-1 focus-visible:outline-dashed focus-visible:outline-[var(--glow-outline)] focus-visible:outline-offset-[10px] focus-visible:ring-0';

function Button({
  className,
  variant,
  size,
  asChild = false,
  children,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const resolvedVariant = variant ?? 'default';
  const resolvedSize = size ?? 'default';
  const constellation =
    resolvedSize !== 'icon' &&
    resolvedVariant !== 'ghost' &&
    resolvedVariant !== 'link';
  const contentSize = resolvedSize === 'sm' || resolvedSize === 'lg' ? resolvedSize : 'default';
  const tone: Tone = resolvedVariant === 'destructive' ? 'destructive' : 'default';

  if (asChild) {
    if (!constellation) {
      return (
        <Slot
          data-slot="button"
          className={cn(buttonVariants({ variant, size }), className)}
          {...props}
        >
          {children}
        </Slot>
      );
    }
    const child = React.Children.only(children) as React.ReactElement<{
      className?: string;
      children?: React.ReactNode;
    }>;
    return React.cloneElement(child, {
      className: cn(
        buttonVariants({ variant, size }),
        constellationClass,
        child.props.className,
        className,
      ),
      children: (
        <ConstellationContent size={contentSize} tone={tone}>
          {child.props.children}
        </ConstellationContent>
      ),
    });
  }

  return (
    <button
      data-slot="button"
      className={cn(
        buttonVariants({ variant, size }),
        constellation && constellationClass,
        className,
      )}
      {...props}
    >
      {constellation ? (
        <ConstellationContent size={contentSize} tone={tone}>
          {children}
        </ConstellationContent>
      ) : (
        children
      )}
    </button>
  );
}

export { Button, buttonVariants };
