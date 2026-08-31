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
    'relative inline-flex items-center justify-center gap-2 whitespace-nowrap',
    'font-mono text-[0.75rem] uppercase tracking-[0.12em] select-none',
    'transition-[background-color,color,border-color,opacity] duration-200',
    'ease-[cubic-bezier(0.2,0,0,1)]',
    'disabled:pointer-events-none disabled:opacity-40',
    '[&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:transition-transform [&_svg]:duration-200',
  ].join(' '),
  {
    variants: {
      variant: {
        default:
          'bg-foreground text-background hover:opacity-90 [&_svg]:hover:translate-x-0.5',
        primary: 'bg-primary text-primary-foreground hover:opacity-90',
        outline: 'border border-foreground/25 bg-transparent hover:bg-foreground hover:text-background',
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
