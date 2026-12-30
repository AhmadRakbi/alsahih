import { notFound } from 'next/navigation';

import { AppShell } from '@/components/layout/app-shell';
import { ResourceDetailsPage } from '@/components/resource/resource-details-page';
import { getResourceBySegment } from '@/lib/resources';

type MasterResourceDetailsPageProps = {
  params: Promise<{ resource: string; id: string }>;
};

export default async function MasterResourceDetailsPage({
  params,
}: MasterResourceDetailsPageProps) {
  const { resource: resourceKey, id } = await params;
  const resource = getResourceBySegment('master', resourceKey);

  if (!resource) {
    notFound();
  }

  return (
    <AppShell title={`تفاصيل ${resource.singularLabel}`} subtitle={`عرض البيانات الأساسية الخاصة بـ ${resource.singularLabel}.`}>
      <ResourceDetailsPage id={id} resource={resource} />
    </AppShell>
  );
}
