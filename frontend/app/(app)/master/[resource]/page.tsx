import { notFound } from 'next/navigation';

import { AppShell } from '@/components/layout/app-shell';
import { ResourceListPage } from '@/components/resource/resource-list-page';
import { getResourceBySegment } from '@/lib/resources';

type MasterResourcePageProps = {
  params: Promise<{ resource: string }>;
};

export default async function MasterResourcePage({ params }: MasterResourcePageProps) {
  const { resource: resourceKey } = await params;
  const resource = getResourceBySegment('master', resourceKey);

  if (!resource) {
    notFound();
  }

  return (
    <AppShell title={resource.label} subtitle={`قائمة ${resource.label} مع البحث والفلاتر والإجراءات الأساسية.`}>
      <ResourceListPage resource={resource} />
    </AppShell>
  );
}
