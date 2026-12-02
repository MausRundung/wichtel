import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium [&>svg]:size-3',
  {
    variants: {
      variant: {
        default: 'border-[#3758ff]/25 bg-[#3758ff]/10 text-[#3758ff]',
        secondary: 'border-white/[0.08] bg-[#141416] text-[#a1a1aa]',
        destructive: 'border-[#de0078]/25 bg-[#de0078]/10 text-[#de0078]',
        outline: 'border-white/[0.08] text-[#a1a1aa]',
        success: 'border-[#4faa34]/25 bg-[#4faa34]/10 text-[#4faa34]',
        warning: 'border-[#ffc425]/25 bg-[#ffc425]/10 text-[#ffc425]',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
