import { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

type StateBlockProps = {
  title: string;
  description: string;
  tone?: 'default' | 'warning' | 'danger' | 'success';
  action?: {
    label: string;
    onClick: () => void;
  };
  icon?: ReactNode;
};

const toneClassMap = {
  default: 'border-border bg-panel text-foreground',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  danger: 'border-danger/30 bg-danger/10 text-danger',
  success: 'border-success/30 bg-success/10 text-success',
};

export function StateBlock({
  title,
  description,
  tone = 'default',
  action,
  icon,
}: StateBlockProps) {
  return (
    <Card className={toneClassMap[tone]}>
      <CardContent className="flex flex-col items-start gap-3 py-8">
        {icon}
        <div>
          <h3 className="text-base font-semibold">{title}</h3>
          <p className="mt-1 text-sm opacity-90">{description}</p>
        </div>
        {action ? (
          <Button variant={tone === 'danger' ? 'danger' : 'outline'} onClick={action.onClick}>
            {action.label}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
