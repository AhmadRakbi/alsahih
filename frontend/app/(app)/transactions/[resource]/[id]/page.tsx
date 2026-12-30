import { notFound } from 'next/navigation';

import { AppShell } from '@/components/layout/app-shell';
import { ResourceDetailsPage } from '@/components/resource/resource-details-page';
import { getResourceBySegment } from '@/lib/resources';

type TransactionResourceDetailsPageProps = {
  params: Promise<{ resource: string; id: string }>;
};

export default async function TransactionResourceDetailsPage({
  params,
}: TransactionResourceDetailsPageProps) {
  const { resource: resourceKey, id } = await params;
  const resource = getResourceBySegment('transactions', resourceKey);

  if (!resource) {
    notFound();
  }

  return (
    <AppShell title={`تفاصيل ${resource.singularLabel}`} subtitle={`حالة المستند وبياناته الأساسية والإجراءات التشغيلية.`}>
      <ResourceDetailsPage id={id} resource={resource} />
    </AppShell>
  );
}
