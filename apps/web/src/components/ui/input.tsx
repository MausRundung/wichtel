import * as React from 'react';
import { cn } from '@/lib/utils';

const Input = React.forwardRef<
  HTMLInputElement,
  React.ComponentProps<'input'> & { subdued?: boolean }
>(
  ({ className, type, value, subdued, ...props }, ref) => {
    const innerRef = React.useRef<HTMLInputElement>(null);
    const fieldRef = React.useRef<HTMLDivElement>(null);
    const updateRef = React.useRef<(() => void) | null>(null);
    React.useImperativeHandle(ref, () => innerRef.current as HTMLInputElement, []);

    React.useEffect(() => {
      const input = innerRef.current;
      const field = fieldRef.current;
      if (!input || !field) return;
      const inputEl = input;
      const fieldEl = field;

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const context = ctx;

      let relaxTimer: ReturnType<typeof setTimeout> | undefined;

      function measure(text: string) {
        if (!text) return 0;
        const style = getComputedStyle(inputEl);
        context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const raw = context.measureText(text).width;
        const spacing = Number.parseFloat(style.letterSpacing) || 0;
        return raw + Math.max(0, text.length - 1) * spacing;
      }

      function caretX() {
        const style = getComputedStyle(inputEl);
        let position = inputEl.value.length;
        try {
          position = inputEl.selectionStart ?? position;
        } catch {
          // date and other segmented inputs do not expose selectionStart
        }
        const before = inputEl.value.slice(0, position);
        const beforeWidth = measure(before);
        let x = beforeWidth;
        if (style.textAlign === 'center') {
          x = (inputEl.clientWidth - measure(inputEl.value)) / 2 + beforeWidth;
        } else if (style.textAlign === 'right') {
          x = inputEl.clientWidth - measure(inputEl.value) + beforeWidth;
        }
        const edge = Math.min(12, inputEl.clientWidth / 2);
        return Math.max(edge, Math.min(inputEl.clientWidth - edge, x));
      }

      function update(stretch = false) {
        fieldEl.style.setProperty('--mx', `${caretX()}px`);
        if (!stretch) return;
        fieldEl.style.setProperty('--bead-w', '68px');
        if (relaxTimer) clearTimeout(relaxTimer);
        relaxTimer = setTimeout(
          () => fieldEl.style.setProperty('--bead-w', '44px'),
          110,
        );
      }

      const onInput = () => update(true);
      const onMove = () => update(false);

      updateRef.current = onMove;
      inputEl.addEventListener('focus', onMove);
      inputEl.addEventListener('input', onInput);
      inputEl.addEventListener('keyup', onMove);
      inputEl.addEventListener('click', onMove);
      inputEl.addEventListener('scroll', onMove);
      window.addEventListener('resize', onMove);
      if (document.activeElement === inputEl) onMove();

      return () => {
        inputEl.removeEventListener('focus', onMove);
        inputEl.removeEventListener('input', onInput);
        inputEl.removeEventListener('keyup', onMove);
        inputEl.removeEventListener('click', onMove);
        inputEl.removeEventListener('scroll', onMove);
        window.removeEventListener('resize', onMove);
        if (relaxTimer) clearTimeout(relaxTimer);
        updateRef.current = null;
      };
    }, []);

    React.useEffect(() => {
      updateRef.current?.();
    }, [value]);

    return (
      <div
        ref={fieldRef}
        className="group/mercury flex w-full flex-col has-[input:disabled]:opacity-40"
      >
        <input
          ref={innerRef}
          type={type}
          data-slot="input"
          value={value}
          className={cn(
            'w-full border-0 bg-transparent px-0 pb-3.5 pt-2 text-[1.25rem] font-[350] tracking-[-0.01em] text-foreground caret-[var(--caret)] outline-none transition-colors placeholder:text-muted-foreground/60 focus:placeholder:text-muted-foreground/35 disabled:pointer-events-none disabled:cursor-not-allowed',
            subdued &&
              'placeholder:text-muted-foreground/35 focus:placeholder:text-muted-foreground/20',
            className,
          )}
          {...props}
        />
        <div
          className={cn(
            'relative h-px w-full',
            subdued ? 'bg-border/60' : 'bg-border',
          )}
          aria-hidden="true"
        >
          <div
            className="pointer-events-none absolute left-[var(--mx,0px)] top-1/2 h-[3px] w-[var(--bead-w,44px)] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-0 group-focus-within/mercury:opacity-100"
            style={{
              background:
                'radial-gradient(ellipse at center, var(--bead-core) 0%, var(--bead-mid) 45%, transparent 76%)',
              boxShadow: '0 0 14px var(--bead-glow)',
              transition:
                'left 0.14s cubic-bezier(0.22, 1, 0.36, 1), width 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.25s ease',
            }}
          />
        </div>
      </div>
    );
  },
);
Input.displayName = 'Input';

export { Input };
