import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium [&>svg]:size-3',
  {
    variants: {
      variant: {
        default: 'border-accent-blue/25 bg-accent-blue/10 text-accent-blue',
        secondary: 'border-border bg-card text-muted-foreground',
        destructive: 'border-destructive/25 bg-destructive/10 text-destructive',
        outline: 'border-border text-muted-foreground',
        success: 'border-accent-green/25 bg-accent-green/10 text-accent-green',
        warning: 'border-accent-yellow/25 bg-accent-yellow/10 text-accent-yellow',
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
