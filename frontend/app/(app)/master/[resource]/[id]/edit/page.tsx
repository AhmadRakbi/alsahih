import { notFound } from 'next/navigation';

import { AppShell } from '@/components/layout/app-shell';
import { ResourceFormPage } from '@/components/resource/resource-form-page';
import { getResourceBySegment } from '@/lib/resources';

type MasterResourceEditPageProps = {
  params: Promise<{ resource: string; id: string }>;
};

export default async function MasterResourceEditPage({ params }: MasterResourceEditPageProps) {
  const { resource: resourceKey, id } = await params;
  const resource = getResourceBySegment('master', resourceKey);

  if (!resource) {
    notFound();
  }

  return (
    <AppShell title={`تعديل ${resource.singularLabel}`} subtitle={`تحديث بيانات ${resource.singularLabel} الحالية.`}>
      <ResourceFormPage resource={resource} mode="edit" recordId={id} />
    </AppShell>
  );
}
