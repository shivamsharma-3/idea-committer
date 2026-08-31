'use client';

import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/*
 * The press is the important part. A button that only changes colour on hover
 * feels like a link; one that gives 1px of travel and a fractional scale on
 * :active feels like it was pushed. Both are subtle enough to register as
 * quality rather than as animation.
 */
const buttonVariants = cva(
  [
    'relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md',
    'text-sm font-medium select-none',
    'transition-[background-color,color,border-color,opacity,box-shadow,transform]',
    'duration-200 ease-[cubic-bezier(0.25,1,0.5,1)]',
    'active:translate-y-px active:scale-[0.985]',
    'disabled:pointer-events-none disabled:opacity-45 disabled:active:translate-y-0 disabled:active:scale-100',
    '[&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:transition-transform [&_svg]:duration-300',
    '[&_svg]:ease-[cubic-bezier(0.16,1,0.3,1)]',
  ].join(' '),
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-soft hover:bg-primary/92 hover:shadow-float hover:-translate-y-px [&_svg]:hover:translate-x-0.5',
        outline:
          'border border-input bg-transparent hover:bg-accent hover:text-accent-foreground hover:border-foreground/25 hover:-translate-y-px',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
        link: 'text-foreground underline underline-offset-4 decoration-border hover:decoration-foreground',
        quiet: 'text-muted-foreground hover:text-foreground',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-8 rounded px-3 text-[0.8125rem]',
        lg: 'h-12 rounded-lg px-6 text-base',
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
