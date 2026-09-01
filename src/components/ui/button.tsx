'use client';

import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/*
 * `.cta` (globals.css) owns the hover treatment: a solid ground that wipes in
 * from the left while the label inverts. Only the two solid variants opt into
 * it. Ghost, link and quiet stay quiet on purpose - a page where every control
 * animates has no emphasis left to give the one that matters.
 *
 * The wipe lives on a real `.cta-fill` span rather than a pseudo-element, so
 * it behaves the same whether this renders as a <button>, an <a>, or whatever
 * a Slot pass-through hands it.
 */
const buttonVariants = cva(
  [
    'relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md',
    'text-sm font-medium select-none',
    'transition-[background-color,color,border-color,opacity] duration-200',
    'ease-[cubic-bezier(0.25,1,0.5,1)]',
    'disabled:pointer-events-none disabled:opacity-45',
    '[&_svg]:size-4 [&_svg]:shrink-0',
  ].join(' '),
  {
    variants: {
      variant: {
        default: 'cta bg-primary text-primary-foreground shadow-soft',
        outline: 'cta cta-quiet border border-input bg-transparent',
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
  ({ className, variant, size, asChild = false, children, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    const wipes = variant == null || variant === 'default' || variant === 'outline';
    const fill = wipes ? <span className="cta-fill" aria-hidden /> : null;
    const classes = cn(buttonVariants({ variant, size, className }));

    // Slot renders the single child in place of the button, so the fill has to
    // go inside that child rather than beside it.
    if (asChild && React.isValidElement(children)) {
      const child = children as React.ReactElement<{ children?: React.ReactNode }>;
      return (
        <Comp className={classes} ref={ref} {...props}>
          {React.cloneElement(
            child,
            undefined,
            <>
              {fill}
              {child.props.children}
            </>,
          )}
        </Comp>
      );
    }

    return (
      <Comp className={classes} ref={ref} {...props}>
        {fill}
        {children}
      </Comp>
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
