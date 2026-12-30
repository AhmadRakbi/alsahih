'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { LiveClockCard } from '@/components/dashboard/live-clock-card';
import { StatCard } from '@/components/dashboard/stat-card';
import { AppShell } from '@/components/layout/app-shell';
import { apiGet } from '@/lib/api';
import { formatMoney, useAppSettings } from '@/lib/app-settings';
import { canAccess, loadPermissionMap } from '@/lib/permissions';

type DashboardStats = {
  customers: number;
  suppliers: number;
  products: number;
  vehicles: number;
  openTrips: number;
  sales: number;
  receipts: number;
  cashOnHand: number;
  inventoryValue: number;
  receivables: number;
  payables: number;
};

type DashboardSummaryResponse = {
  counts?: {
    customers?: number | null;
    suppliers?: number | null;
    products?: number | null;
    vehicles?: number | null;
    openTrips?: number | null;
  };
  totals?: {
    sales?: number | null;
    receipts?: number | null;
    cashOnHand?: number | null;
    inventoryValue?: number | null;
    receivables?: number | null;
    payables?: number | null;
  };
};

const emptyStats: DashboardStats = {
  customers: 0,
  suppliers: 0,
  products: 0,
  vehicles: 0,
  openTrips: 0,
  sales: 0,
  receipts: 0,
  cashOnHand: 0,
  inventoryValue: 0,
  receivables: 0,
  payables: 0,
};

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats>(emptyStats);
  const appSettings = useAppSettings();
  const permissionMap = useMemo(() => loadPermissionMap(), []);
  const canCreatePurchaseInvoice = canAccess(permissionMap, 'purchase-invoices', 'create');
  const canCreateSalesInvoice = canAccess(permissionMap, 'sales-invoices', 'create');
  const canCreateOpeningBalance = canAccess(permissionMap, 'opening-balances', 'create');

  useEffect(() => {
    let active = true;

    async function loadDashboardSummary() {
      try {
        const summary = await apiGet<DashboardSummaryResponse>('/reports/dashboard-summary');

        if (!active) return;

        setStats({
          customers: Number(summary.counts?.customers ?? 0),
          suppliers: Number(summary.counts?.suppliers ?? 0),
          products: Number(summary.counts?.products ?? 0),
          vehicles: Number(summary.counts?.vehicles ?? 0),
          openTrips: Number(summary.counts?.openTrips ?? 0),
          sales: Number(summary.totals?.sales ?? 0),
          receipts: Number(summary.totals?.receipts ?? 0),
          cashOnHand: Number(summary.totals?.cashOnHand ?? 0),
          inventoryValue: Number(summary.totals?.inventoryValue ?? 0),
          receivables: Number(summary.totals?.receivables ?? 0),
          payables: Number(summary.totals?.payables ?? 0),
        });
      } catch {
        if (!active) return;

        setStats(emptyStats);
      }
    }

    void loadDashboardSummary();

    return () => {
      active = false;
    };
  }, []);
return (
    <AppShell
      title="لوحة التحكم"
      subtitle="نظرة تشغيلية سريعة على الحركة اليومية والبيانات المالية الأهم."
      favoriteActions={
        <>
          {canCreatePurchaseInvoice ? (
            <Link
              href="/transactions/purchase-invoices/new"
              className="inline-flex h-10 min-w-[150px] items-center justify-center rounded-xl border border-success/35 bg-success px-4 text-sm font-bold text-white shadow-sm transition hover:bg-success/90"
              title="فتح فاتورة شراء"
            >
              فتح فاتورة شراء
            </Link>
          ) : null}
          {canCreateSalesInvoice ? (
            <Link
              href="/transactions/sales-invoices/new"
              className="inline-flex h-10 min-w-[150px] items-center justify-center rounded-xl border border-danger/35 bg-danger px-4 text-sm font-bold text-white shadow-sm transition hover:bg-danger/90"
              title="فتح فاتورة بيع"
            >
              فتح فاتورة بيع
            </Link>
          ) : null}
        </>
      }
    >
      <div className="space-y-3">
        <LiveClockCard timezone={appSettings.timezone} />
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
          <StatCard
            title="الرصيد النقدي"
            value={formatMoney(stats.cashOnHand, appSettings)}
            hint="إجمالي رصيد الحافظات النقدية"
            headerAction={
              canCreateOpeningBalance ? (
                <Link
                  href="/operations/opening-balance-documents/new?targetType=CASH"
                  className="inline-flex h-[1.875rem] items-center justify-center rounded-xl border border-border bg-panel px-3 text-[11px] font-semibold text-foreground transition hover:bg-accent-soft/50"
                >
                  إضافة رصيد نقدي
                </Link>
              ) : null
            }
          />
          <StatCard
            title="قيمة المخزون"
            value={formatMoney(stats.inventoryValue, appSettings)}
            hint="القيمة التقديرية حسب سعر الشراء"
          />
          <StatCard title="ذمم العملاء" value={formatMoney(stats.receivables, appSettings)} hint="المستحق لك على العملاء" />
          <StatCard title="ذمم الموردين" value={formatMoney(stats.payables, appSettings)} hint="المستحق عليك للموردين" />
          <StatCard title="ملخص المبيعات" value={formatMoney(stats.sales, appSettings)} />
          <StatCard title="ملخص التحصيلات" value={formatMoney(stats.receipts, appSettings)} />
        </div>

        <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <StatCard title="الرحلات المفتوحة" value={stats.openTrips} hint="رحلات قيد التنفيذ أو مفتوحة" compact />
          <StatCard title="عدد العملاء" value={stats.customers} compact />
          <StatCard title="عدد الموردين" value={stats.suppliers} compact />
          <StatCard title="عدد المواد" value={stats.products} compact />
          <StatCard title="عدد السيارات" value={stats.vehicles} compact />
        </div>
      </div>
    </AppShell>
  );
}
