import { notFound } from 'next/navigation';

import { AppShell } from '@/components/layout/app-shell';
import { ResourceFormPage } from '@/components/resource/resource-form-page';
import { getResourceBySegment } from '@/lib/resources';

type OperationalResourceCreatePageProps = {
  params: Promise<{ resource: string }>;
};

export default async function OperationalResourceCreatePage({
  params,
}: OperationalResourceCreatePageProps) {
  const { resource: resourceKey } = await params;
  const resource = getResourceBySegment('operations', resourceKey);

  if (!resource) {
    notFound();
  }

  return (
    <AppShell title={`إضافة ${resource.singularLabel}`} subtitle={`إنشاء سجل جديد ضمن ${resource.label}.`}>
      <ResourceFormPage resource={resource} />
    </AppShell>
  );
}
