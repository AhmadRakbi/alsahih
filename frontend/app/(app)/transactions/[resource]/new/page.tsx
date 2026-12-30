import { notFound } from 'next/navigation';

import { AppShell } from '@/components/layout/app-shell';
import { ResourceFormPage } from '@/components/resource/resource-form-page';
import { getResourceBySegment } from '@/lib/resources';

type TransactionResourceCreatePageProps = {
  params: Promise<{ resource: string }>;
};

export default async function TransactionResourceCreatePage({
  params,
}: TransactionResourceCreatePageProps) {
  const { resource: resourceKey } = await params;
  const resource = getResourceBySegment('transactions', resourceKey);

  if (!resource) {
    notFound();
  }

  return (
    <AppShell title={`إضافة ${resource.singularLabel}`} subtitle={`إدخال مستند جديد ضمن ${resource.label}.`}>
      <ResourceFormPage resource={resource} />
    </AppShell>
  );
}
