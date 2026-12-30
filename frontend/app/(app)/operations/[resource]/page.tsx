import { notFound } from 'next/navigation';

import { AppShell } from '@/components/layout/app-shell';
import { ResourceListPage } from '@/components/resource/resource-list-page';
import { getResourceBySegment } from '@/lib/resources';

type OperationalResourcePageProps = {
  params: Promise<{ resource: string }>;
};

export default async function OperationalResourcePage({
  params,
}: OperationalResourcePageProps) {
  const { resource: resourceKey } = await params;
  const resource = getResourceBySegment('operations', resourceKey);

  if (!resource) {
    notFound();
  }

  return (
    <AppShell title={resource.label} subtitle={`إدارة ${resource.label} ضمن طبقة الجاهزية التشغيلية.`}>
      <ResourceListPage resource={resource} />
    </AppShell>
  );
}
