import { notFound } from 'next/navigation';

import { AppShell } from '@/components/layout/app-shell';
import { ResourceListPage } from '@/components/resource/resource-list-page';
import { getResourceBySegment } from '@/lib/resources';

type TransactionResourcePageProps = {
  params: Promise<{ resource: string }>;
};

export default async function TransactionResourcePage({
  params,
}: TransactionResourcePageProps) {
  const { resource: resourceKey } = await params;
  const resource = getResourceBySegment('transactions', resourceKey);

  if (!resource) {
    notFound();
  }

  return (
    <AppShell title={resource.label} subtitle={`إدارة ${resource.label} مع حالات المستندات وإجراءات الاعتماد.`}>
      <ResourceListPage resource={resource} />
    </AppShell>
  );
}
