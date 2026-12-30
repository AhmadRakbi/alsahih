import { notFound } from 'next/navigation';

import { AppShell } from '@/components/layout/app-shell';
import { ResourceFormPage } from '@/components/resource/resource-form-page';
import { getResourceBySegment } from '@/lib/resources';

type MasterResourceCreatePageProps = {
  params: Promise<{ resource: string }>;
};

export default async function MasterResourceCreatePage({
  params,
}: MasterResourceCreatePageProps) {
  const { resource: resourceKey } = await params;
  const resource = getResourceBySegment('master', resourceKey);

  if (!resource) {
    notFound();
  }

  return (
    <AppShell title={`إضافة ${resource.singularLabel}`} subtitle={`إدخال سجل جديد ضمن ${resource.label}.`}>
      <ResourceFormPage resource={resource} />
    </AppShell>
  );
}
