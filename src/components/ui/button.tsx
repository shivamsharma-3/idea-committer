'use client';

import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/*
 * v2 buttons are blocks, not pills. Square, bordered or filled solid, with
 * monospace uppercase labels so they read as controls rather than as prose.
 * The press state is a colour inversion rather than a lift - nothing in this
 * system floats.
 */
const buttonVariants = cva(
  [
    'relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg',
    'font-mono text-[0.75rem] uppercase tracking-[0.12em] select-none',
    'transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
    'active:translate-y-px active:scale-[0.99]',
    'disabled:pointer-events-none disabled:opacity-40 disabled:active:translate-y-0',
    '[&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:transition-transform [&_svg]:duration-300',
  ].join(' '),
  {
    variants: {
      variant: {
        default:
          'bg-gradient-to-br from-primary to-primary-bright text-primary-foreground shadow-glow hover:-translate-y-0.5 hover:shadow-float [&_svg]:hover:translate-x-0.5',
        ink: 'bg-foreground text-background shadow-soft hover:-translate-y-0.5 hover:shadow-float',
        primary:
          'bg-gradient-to-br from-primary to-primary-bright text-primary-foreground shadow-glow hover:-translate-y-0.5',
        outline:
          'border bg-transparent hover:border-primary/50 hover:bg-primary/[0.06] hover:-translate-y-0.5',
        ghost: 'hover:bg-muted',
        link: 'text-foreground underline underline-offset-4 decoration-border hover:decoration-foreground',
        quiet: 'text-muted-foreground hover:text-foreground',
      },
      size: {
        default: 'h-11 px-5',
        sm: 'h-8 px-3 text-[0.6875rem]',
        lg: 'h-14 px-7 text-[0.8125rem]',
        icon: 'h-9 w-9',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
