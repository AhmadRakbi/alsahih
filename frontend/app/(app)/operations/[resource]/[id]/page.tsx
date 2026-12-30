import { notFound } from 'next/navigation';

import { AppShell } from '@/components/layout/app-shell';
import { ResourceDetailsPage } from '@/components/resource/resource-details-page';
import { getResourceBySegment } from '@/lib/resources';

type OperationalResourceDetailsPageProps = {
  params: Promise<{ resource: string; id: string }>;
};

export default async function OperationalResourceDetailsPage({
  params,
}: OperationalResourceDetailsPageProps) {
  const { resource: resourceKey, id } = await params;
  const resource = getResourceBySegment('operations', resourceKey);

  if (!resource) {
    notFound();
  }

  return (
    <AppShell title={`تفاصيل ${resource.singularLabel}`} subtitle={`عرض تفصيلي قابل للطباعة والمراجعة.`}>
      <ResourceDetailsPage id={id} resource={resource} />
    </AppShell>
  );
}
