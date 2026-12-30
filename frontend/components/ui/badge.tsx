import { HTMLAttributes, ReactNode } from 'react';

import { cn } from '@/lib/utils';

export function Badge({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-3 py-1 text-xs font-medium',
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}
