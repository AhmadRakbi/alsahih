import { ReactNode } from 'react';

import { cn } from '@/lib/utils';

export function PageToolbar({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-2xl border border-border bg-panel px-4 py-4 shadow-sm md:flex-row md:items-center md:justify-between print:hidden',
        className,
      )}
    >
      {children}
    </div>
  );
}
