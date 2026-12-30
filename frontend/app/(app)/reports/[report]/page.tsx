import { notFound } from 'next/navigation';

import { AppShell } from '@/components/layout/app-shell';
import { ProfitReportPage } from '@/components/reports/profit-report-page';
import { ReportPage } from '@/components/reports/report-page';
import { getReportConfig } from '@/lib/report-configs';

type ReportPageProps = {
  params: Promise<{ report: string }>;
};

export default async function ReportsPage({ params }: ReportPageProps) {
  const { report: reportKey } = await params;
  const report = getReportConfig(reportKey);

  if (!report) {
    notFound();
  }

  return (
    <AppShell title={report.label} subtitle={report.description}>
      {report.key === 'profit-summary' ? <ProfitReportPage /> : <ReportPage report={report} />}
    </AppShell>
  );
}
