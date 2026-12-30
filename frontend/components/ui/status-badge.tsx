import { Badge } from '@/components/ui/badge';
import { StatusValue } from '@/lib/types';

const statusMap: Record<
  StatusValue,
  {
    label: string;
    className: string;
  }
> = {
  ACTIVE: { label: 'نشط', className: 'bg-success/15 text-success' },
  INACTIVE: { label: 'غير نشط', className: 'bg-muted/15 text-muted' },
  LOCKED: { label: 'مقفل', className: 'bg-danger/15 text-danger' },
  DRAFT: { label: 'مسودة', className: 'bg-muted/15 text-muted' },
  SUBMITTED: { label: 'بانتظار الاعتماد', className: 'bg-warning/15 text-warning' },
  APPROVED: { label: 'معتمد', className: 'bg-success/15 text-success' },
  CANCELLED: { label: 'ملغي', className: 'bg-danger/15 text-danger' },
  OPEN: { label: 'مفتوح', className: 'bg-accent-soft text-accent' },
  IN_PROGRESS: { label: 'قيد التنفيذ', className: 'bg-warning/15 text-warning' },
  CLOSED: { label: 'مغلق', className: 'bg-muted/15 text-foreground' },
  UNPAID: { label: 'غير مدفوع', className: 'bg-danger/15 text-danger' },
  PARTIAL: { label: 'جزئي', className: 'bg-warning/15 text-warning' },
  PAID: { label: 'مدفوع', className: 'bg-success/15 text-success' },
};

const fallbackStatus = {
  label: 'غير محدد',
  className: 'bg-muted/15 text-muted',
};

type StatusBadgeProps = {
  value?: string | null;
};

export function StatusBadge({ value }: StatusBadgeProps) {
  const normalizedValue = typeof value === 'string' ? value.toUpperCase() : '';
  const status =
    statusMap[normalizedValue as StatusValue] ??
    (normalizedValue
      ? {
          label: normalizedValue.replace(/_/g, ' '),
          className: 'bg-muted/15 text-foreground',
        }
      : fallbackStatus);

  return <Badge className={status.className}>{status.label}</Badge>;
}
