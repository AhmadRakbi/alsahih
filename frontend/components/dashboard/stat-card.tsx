import { ReactNode } from 'react';

import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

type StatCardProps = {
  title: string;
  value: string | number;
  hint?: string;
  action?: ReactNode;
  headerAction?: ReactNode;
  className?: string;
  compact?: boolean;
};

export function StatCard({
  title,
  value,
  hint,
  action,
  headerAction,
  className,
  compact = false,
}: StatCardProps) {
  return (
    <Card className={cn('h-full overflow-hidden', className)}>
      <CardContent className={cn(compact ? 'space-y-0.5 px-4 py-2' : 'space-y-0.5 px-4 py-2.5')}>
        {headerAction ? (
          <div dir="rtl" className="flex items-start justify-between gap-2">
            <p className={cn('font-medium leading-5 text-muted', compact ? 'text-[11px]' : 'text-xs')}>{title}</p>
            <div className="shrink-0">{headerAction}</div>
          </div>
        ) : (
          <p className={cn('font-medium leading-5 text-muted', compact ? 'text-[11px]' : 'text-xs')}>{title}</p>
        )}
        <p className={cn('font-bold leading-none text-foreground', compact ? 'text-[1.8rem]' : 'text-[2rem]')}>
          {value}
        </p>
        {hint ? <p className="text-[11px] leading-4 text-muted">{hint}</p> : null}
        {action ? <div className="pt-0">{action}</div> : null}
      </CardContent>
    </Card>
  );
}
