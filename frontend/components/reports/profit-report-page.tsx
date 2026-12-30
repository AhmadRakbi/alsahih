'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { StateBlock } from '@/components/ui/state-block';
import { apiGet } from '@/lib/api';
import { AppSettingsSummary, formatMaybeMoney, useAppSettings } from '@/lib/app-settings';

const PROFIT_PASSWORD_STORAGE_KEY = 'profit_report_password';

type ComparisonMetric = {
  current: number;
  previous: number;
  difference: number;
  changePercent: number | null;
  direction: 'UP' | 'DOWN' | 'FLAT';
};

type ProfitSummaryResponse = {
  period?: { from: string | null; to: string | null };
  comparisonPeriod?: { from: string | null; to: string | null };
  metrics: {
    openingCapitalAmount: number;
    salesAmount: number;
    salesReturnsAmount: number;
    netSalesAmount: number;
    purchaseAmount: number;
    costOfGoodsSoldAmount: number;
    grossProfitAmount: number;
    operatingExpensesAmount: number;
    operatingProfitAmount: number;
    otherIncomeAmount: number;
    otherExpensesAmount: number;
    netProfitAmount: number;
    estimatedCapitalAmount: number;
    salesInvoicesCount: number;
    purchaseInvoicesCount: number;
    profitMarginPercent: number;
  };
  statement?: {
    revenue?: {
      grossSalesAmount?: number;
      salesReturnsAmount?: number;
      netSalesAmount?: number;
    };
    costOfGoodsSold?: {
      amount?: number;
    };
    grossProfitAmount?: number;
    operatingExpenses?: {
      amount?: number;
    };
    operatingProfitAmount?: number;
    nonOperating?: {
      otherIncomeAmount?: number;
      otherExpensesAmount?: number;
    };
    netProfitAmount?: number;
  };
  comparison?: {
    metrics: Record<string, ComparisonMetric>;
  };
  formulas: {
    netSales: string;
    grossProfit: string;
    operatingProfit: string;
    netProfit: string;
  };
  generatedAt: string;
};

export function ProfitReportPage() {
  const appSettings = useAppSettings();
  const [passwordInput, setPasswordInput] = useState('');
  const [password, setPassword] = useState('');
  const [isAuthChecked, setIsAuthChecked] = useState(false);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [reportData, setReportData] = useState<ProfitSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [compareDateFrom, setCompareDateFrom] = useState('');
  const [compareDateTo, setCompareDateTo] = useState('');
  const [appliedFilters, setAppliedFilters] = useState({
    dateFrom: '',
    dateTo: '',
    compareDateFrom: '',
    compareDateTo: '',
  });

  useEffect(() => {
    const cachedPassword =
      typeof window === 'undefined' ? '' : window.sessionStorage.getItem(PROFIT_PASSWORD_STORAGE_KEY) ?? '';

    if (!cachedPassword) {
      setIsAuthChecked(true);
      return;
    }

    setPasswordInput(cachedPassword);
    void unlockReport(cachedPassword, true);
  }, []);

  const generatedAtLabel = useMemo(() => {
    if (!reportData?.generatedAt) {
      return '-';
    }

    const parsed = new Date(reportData.generatedAt);
    if (Number.isNaN(parsed.getTime())) {
      return '-';
    }

    return parsed.toLocaleString('ar-SY');
  }, [reportData?.generatedAt]);

  useEffect(() => {
    if (!isAuthorized || !password) {
      return;
    }

    void refreshReport(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedFilters, isAuthorized, password]);

  function applyFilters() {
    setAppliedFilters({
      dateFrom,
      dateTo,
      compareDateFrom,
      compareDateTo,
    });
  }

  function resetFilters() {
    setDateFrom('');
    setDateTo('');
    setCompareDateFrom('');
    setCompareDateTo('');
    setAppliedFilters({
      dateFrom: '',
      dateTo: '',
      compareDateFrom: '',
      compareDateTo: '',
    });
  }

  async function fetchProfitSummary(profitPassword: string) {
    const params = new URLSearchParams();
    if (appliedFilters.dateFrom) {
      params.set('dateFrom', appliedFilters.dateFrom);
    }
    if (appliedFilters.dateTo) {
      params.set('dateTo', appliedFilters.dateTo);
    }
    if (appliedFilters.compareDateFrom) {
      params.set('compareDateFrom', appliedFilters.compareDateFrom);
    }
    if (appliedFilters.compareDateTo) {
      params.set('compareDateTo', appliedFilters.compareDateTo);
    }

    return apiGet<ProfitSummaryResponse>(
      `/reports/profit-summary${params.toString() ? `?${params.toString()}` : ''}`,
      {
      headers: {
        'x-profit-password': profitPassword,
      },
      },
    );
  }

  async function unlockReport(inputPassword: string, silent = false) {
    const normalizedPassword = inputPassword.trim();

    if (!normalizedPassword) {
      if (!silent) {
        setAuthError('يرجى إدخال كلمة السر.');
      }
      setIsAuthChecked(true);
      return;
    }

    if (!silent) {
      setAuthError(null);
    }

    setAuthLoading(true);
    setLoadError(null);

    try {
      const payload = await fetchProfitSummary(normalizedPassword);
      setPassword(normalizedPassword);
      setReportData(payload);
      setIsAuthorized(true);
      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem(PROFIT_PASSWORD_STORAGE_KEY, normalizedPassword);
      }
    } catch (error) {
      setIsAuthorized(false);
      setPassword('');
      setReportData(null);
      if (typeof window !== 'undefined') {
        window.sessionStorage.removeItem(PROFIT_PASSWORD_STORAGE_KEY);
      }
      if (!silent) {
        setAuthError(extractApiErrorMessage(error, 'كلمة السر غير صحيحة أو الخدمة غير متاحة.'));
      }
    } finally {
      setAuthLoading(false);
      setIsAuthChecked(true);
    }
  }

  async function refreshReport(silent = false) {
    if (!password) {
      return;
    }

    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }

    try {
      const payload = await fetchProfitSummary(password);
      setReportData(payload);
    } catch (error) {
      setLoadError(extractApiErrorMessage(error, 'تعذر تحديث تقرير الأرباح.'));
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }

  function handleUnlockSubmit(event: FormEvent) {
    event.preventDefault();
    void unlockReport(passwordInput);
  }

  function handleLock() {
    setIsAuthorized(false);
    setPassword('');
    setPasswordInput('');
    setReportData(null);
    setAuthError(null);
    setLoadError(null);
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(PROFIT_PASSWORD_STORAGE_KEY);
    }
  }

  if (!isAuthChecked) {
    return (
      <Card>
        <CardContent className="py-8 text-sm text-muted">جار التحقق من صلاحية فتح تقرير الأرباح...</CardContent>
      </Card>
    );
  }

  if (!isAuthorized) {
    return (
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>تقرير الأرباح محمي</CardTitle>
          <CardDescription>
            أدخل كلمة السر الخاصة بتقرير الأرباح. يمكنك تعيينها أو تغييرها من الإعدادات الرئيسية ضمن قسم كلمات مرور
            الشاشات الحساسة.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form className="space-y-4" onSubmit={handleUnlockSubmit}>
            <Input
              type="password"
              value={passwordInput}
              onChange={(event) => setPasswordInput(event.target.value)}
              placeholder="أدخل كلمة السر"
              autoComplete="current-password"
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" loading={authLoading}>
                فتح التقرير
              </Button>
              <Link href="/dashboard">
                <Button type="button" variant="outline">
                  رجوع
                </Button>
              </Link>
            </div>
          </form>

          {authError ? <StateBlock title="تعذر فتح التقرير" description={authError} tone="danger" /> : null}
        </CardContent>
      </Card>
    );
  }

  if (!reportData) {
    return <StateBlock title="لا توجد بيانات" description="تعذر تحميل تقرير الأرباح." tone="warning" />;
  }

  const metrics = reportData.metrics;
  const formattedMargin = `${metrics.profitMarginPercent.toFixed(2)}%`;
  const marginTone =
    metrics.profitMarginPercent > 0 ? 'text-success' : metrics.profitMarginPercent < 0 ? 'text-danger' : 'text-foreground';
  const periodLabel = formatReportPeriod(reportData.period);
  const comparisonPeriodLabel = formatReportPeriod(reportData.comparisonPeriod);
  const comparisonMetricMap = reportData.comparison?.metrics ?? {};
  const orderedComparisonMetrics = getOrderedProfitComparisonMetrics(comparisonMetricMap);
  const statementCards = [
    {
      title: 'المبيعات',
      rows: [
        ['إجمالي المبيعات', metrics.salesAmount, 'salesAmount'],
        ['مرتجعات المبيعات', metrics.salesReturnsAmount, 'salesReturnsAmount'],
        ['صافي المبيعات', metrics.netSalesAmount, 'netSalesAmount'],
      ] as const,
    },
    {
      title: 'التكلفة والتشغيل',
      rows: [
        ['تكلفة البضاعة المباعة', metrics.costOfGoodsSoldAmount, 'costOfGoodsSoldAmount'],
        ['المصاريف التشغيلية', metrics.operatingExpensesAmount, 'operatingExpensesAmount'],
        ['الربح التشغيلي', metrics.operatingProfitAmount, 'operatingProfitAmount'],
      ] as const,
    },
    {
      title: 'النتيجة النهائية',
      rows: [
        ['إيرادات أخرى', metrics.otherIncomeAmount, 'otherIncomeAmount'],
        ['مصاريف أخرى', metrics.otherExpensesAmount, 'otherExpensesAmount'],
        ['صافي الربح', metrics.netProfitAmount, 'netProfitAmount'],
      ] as const,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => void refreshReport()} loading={loading}>
          تحديث
        </Button>
        <Button type="button" variant="outline" onClick={applyFilters}>
          تطبيق الفلاتر
        </Button>
        <Button type="button" variant="outline" onClick={resetFilters}>
          مسح الفلاتر
        </Button>
        <Button type="button" variant="danger" onClick={handleLock}>
          قفل التقرير
        </Button>
      </div>

      <div className="grid gap-2 md:grid-cols-4">
        <Input
          type="date"
          value={dateFrom}
          onChange={(event) => setDateFrom(event.target.value)}
          placeholder="من تاريخ"
        />
        <Input
          type="date"
          value={dateTo}
          onChange={(event) => setDateTo(event.target.value)}
          placeholder="إلى تاريخ"
        />
        <Input
          type="date"
          value={compareDateFrom}
          onChange={(event) => setCompareDateFrom(event.target.value)}
          placeholder="مقارنة من"
        />
        <Input
          type="date"
          value={compareDateTo}
          onChange={(event) => setCompareDateTo(event.target.value)}
          placeholder="مقارنة إلى"
        />
      </div>

      {loadError ? <StateBlock title="تعذر التحديث" description={loadError} tone="danger" /> : null}

      <Card className="border-border/70">
        <CardContent className="space-y-1 p-4 text-sm">
          <div>الفترة الحالية: {periodLabel}</div>
          <div>فترة المقارنة: {comparisonPeriodLabel}</div>
        </CardContent>
      </Card>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Card className="border-border/70">
          <CardContent className="space-y-1 p-4">
            <div className="text-sm text-muted">رأس المال الافتتاحي</div>
            <div className="text-2xl font-bold">
              {formatMaybeMoney(metrics.openingCapitalAmount, 'openingCapitalAmount', appSettings)}
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/70">
          <CardContent className="space-y-1 p-4">
            <div className="text-sm text-muted">صافي المبيعات</div>
            <div className="text-2xl font-bold">{formatMaybeMoney(metrics.netSalesAmount, 'netSalesAmount', appSettings)}</div>
            <div className="text-xs text-muted">
              إجمالي المبيعات: {formatMaybeMoney(metrics.salesAmount, 'salesAmount', appSettings)} | المرتجعات:{' '}
              {formatMaybeMoney(metrics.salesReturnsAmount, 'salesReturnsAmount', appSettings)}
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/70">
          <CardContent className="space-y-1 p-4">
            <div className="text-sm text-muted">إجمالي المشتريات</div>
            <div className="text-2xl font-bold">{formatMaybeMoney(metrics.purchaseAmount, 'purchaseAmount', appSettings)}</div>
          </CardContent>
        </Card>
        <Card className="border-border/70">
          <CardContent className="space-y-1 p-4">
            <div className="text-sm text-muted">مجمل الربح</div>
            <div className={`text-2xl font-bold ${metrics.grossProfitAmount >= 0 ? 'text-success' : 'text-danger'}`}>
              {formatMaybeMoney(metrics.grossProfitAmount, 'grossProfitAmount', appSettings)}
            </div>
            <div className={`text-xs ${marginTone}`}>هامش الربح: {formattedMargin}</div>
          </CardContent>
        </Card>
        <Card className="border-border/70">
          <CardContent className="space-y-1 p-4">
            <div className="text-sm text-muted">تكلفة البضاعة المباعة</div>
            <div className="text-2xl font-bold">
              {formatMaybeMoney(metrics.costOfGoodsSoldAmount, 'costOfGoodsSoldAmount', appSettings)}
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/70">
          <CardContent className="space-y-1 p-4">
            <div className="text-sm text-muted">المصاريف التشغيلية</div>
            <div className="text-2xl font-bold">
              {formatMaybeMoney(metrics.operatingExpensesAmount, 'operatingExpensesAmount', appSettings)}
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/70">
          <CardContent className="space-y-1 p-4">
            <div className="text-sm text-muted">الربح التشغيلي</div>
            <div className={`text-2xl font-bold ${metrics.operatingProfitAmount >= 0 ? 'text-success' : 'text-danger'}`}>
              {formatMaybeMoney(metrics.operatingProfitAmount, 'operatingProfitAmount', appSettings)}
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/70">
          <CardContent className="space-y-1 p-4">
            <div className="text-sm text-muted">صافي الربح</div>
            <div className={`text-2xl font-bold ${metrics.netProfitAmount >= 0 ? 'text-success' : 'text-danger'}`}>
              {formatMaybeMoney(metrics.netProfitAmount, 'netProfitAmount', appSettings)}
            </div>
            <div className="text-xs text-muted">
              إيرادات أخرى: {formatMaybeMoney(metrics.otherIncomeAmount, 'otherIncomeAmount', appSettings)} | مصاريف أخرى:{' '}
              {formatMaybeMoney(metrics.otherExpensesAmount, 'otherExpensesAmount', appSettings)}
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/70">
          <CardContent className="space-y-1 p-4">
            <div className="text-sm text-muted">رأس المال التقديري الحالي</div>
            <div className="text-2xl font-bold">
              {formatMaybeMoney(metrics.estimatedCapitalAmount, 'estimatedCapitalAmount', appSettings)}
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/70">
          <CardContent className="space-y-1 p-4">
            <div className="text-sm text-muted">عدد الفواتير المعتمدة</div>
            <div className="text-2xl font-bold">
              مبيعات {metrics.salesInvoicesCount} | مشتريات {metrics.purchaseInvoicesCount}
            </div>
            <div className="text-xs text-muted">آخر تحديث: {generatedAtLabel}</div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        {statementCards.map((card) => (
          <Card key={card.title} className="border-border/70">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{card.title}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {card.rows.map(([label, value, fieldKey]) => (
                <div key={label} className="flex items-center justify-between gap-3 rounded-xl border border-border/70 px-3 py-2">
                  <div className="text-sm text-muted">{label}</div>
                  <div className="text-sm font-bold text-foreground">
                    {formatProfitMetricValue(fieldKey, value, appSettings)}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>

      {orderedComparisonMetrics.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>مقارنة الربحية بين الفترتين</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {orderedComparisonMetrics.map(([metricKey, metric]) => {
                const toneClass =
                  metric.direction === 'UP'
                    ? 'text-success'
                    : metric.direction === 'DOWN'
                      ? 'text-danger'
                      : 'text-foreground';

                return (
                  <Card key={metricKey} className="border-border/70">
                    <CardContent className="space-y-1 p-4">
                      <div className="text-sm text-muted">{getProfitMetricLabel(metricKey)}</div>
                      <div className="text-sm">
                        الحالي: {formatProfitMetricValue(metricKey, metric.current, appSettings)}
                      </div>
                      <div className="text-sm text-muted">
                        السابق: {formatProfitMetricValue(metricKey, metric.previous, appSettings)}
                      </div>
                      <div className={`text-sm font-semibold ${toneClass}`}>
                        الفرق: {formatProfitMetricValue(metricKey, metric.difference, appSettings)}
                        {' | '}
                        {metric.changePercent === null ? 'N/A' : `${metric.changePercent}%`}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>المعادلات المعتمدة</CardTitle>
          <CardDescription>تم احتساب التقرير وفق هذه الصيغ:</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted">
          <p>{reportData.formulas.netSales}</p>
          <p>{reportData.formulas.grossProfit}</p>
          <p>{reportData.formulas.operatingProfit}</p>
          <p>{reportData.formulas.netProfit}</p>
        </CardContent>
      </Card>
    </div>
  );
}

function formatReportPeriod(period?: { from: string | null; to: string | null }) {
  if (!period) {
    return 'غير محددة';
  }

  const from = period.from ? new Date(period.from) : null;
  const to = period.to ? new Date(period.to) : null;
  const fromLabel = from && !Number.isNaN(from.getTime()) ? from.toLocaleDateString('ar-SY') : '-';
  const toLabel = to && !Number.isNaN(to.getTime()) ? to.toLocaleDateString('ar-SY') : '-';
  return `${fromLabel} حتى ${toLabel}`;
}

function getOrderedProfitComparisonMetrics(metrics: Record<string, ComparisonMetric>) {
  const preferredOrder = [
    'salesAmount',
    'salesReturnsAmount',
    'netSalesAmount',
    'costOfGoodsSoldAmount',
    'grossProfitAmount',
    'operatingExpensesAmount',
    'operatingProfitAmount',
    'otherIncomeAmount',
    'otherExpensesAmount',
    'netProfitAmount',
    'profitMarginPercent',
    'salesInvoicesCount',
    'purchaseInvoicesCount',
    'estimatedCapitalAmount',
  ];
  const orderedKeys = [
    ...preferredOrder.filter((key) => key in metrics),
    ...Object.keys(metrics).filter((key) => !preferredOrder.includes(key)),
  ];

  return orderedKeys.map((key) => [key, metrics[key]] as const);
}

function getProfitMetricLabel(metricKey: string) {
  const labels: Record<string, string> = {
    openingCapitalAmount: 'رأس المال الافتتاحي',
    salesAmount: 'إجمالي المبيعات',
    salesReturnsAmount: 'مرتجعات المبيعات',
    netSalesAmount: 'صافي المبيعات',
    purchaseAmount: 'إجمالي المشتريات',
    costOfGoodsSoldAmount: 'تكلفة البضاعة المباعة',
    grossProfitAmount: 'مجمل الربح',
    operatingExpensesAmount: 'المصاريف التشغيلية',
    operatingProfitAmount: 'الربح التشغيلي',
    otherIncomeAmount: 'إيرادات أخرى',
    otherExpensesAmount: 'مصاريف أخرى',
    netProfitAmount: 'صافي الربح',
    estimatedCapitalAmount: 'رأس المال التقديري',
    salesInvoicesCount: 'عدد فواتير المبيعات',
    purchaseInvoicesCount: 'عدد فواتير الشراء',
    profitMarginPercent: 'هامش الربح',
  };

  return labels[metricKey] ?? metricKey;
}

function formatProfitMetricValue(metricKey: string, value: number, settings: AppSettingsSummary) {
  if (metricKey === 'profitMarginPercent') {
    return `${Number(value ?? 0).toFixed(2)}%`;
  }

  if (metricKey === 'salesInvoicesCount' || metricKey === 'purchaseInvoicesCount') {
    return new Intl.NumberFormat('ar-SY').format(Number(value ?? 0));
  }

  return formatMaybeMoney(value, metricKey, settings);
}

function extractApiErrorMessage(error: unknown, fallback: string) {
  if (!(error instanceof Error) || !error.message) {
    return fallback;
  }

  try {
    const parsed = JSON.parse(error.message) as {
      message?: string | string[];
      error?: string | { message?: string | string[] };
    };
    if (typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error;
    }
    if (typeof parsed.error === 'object' && parsed.error !== null) {
      if (Array.isArray(parsed.error.message) && parsed.error.message.length > 0) {
        return parsed.error.message.join(' | ');
      }
      if (typeof parsed.error.message === 'string' && parsed.error.message.trim()) {
        return parsed.error.message;
      }
    }
    if (Array.isArray(parsed.message) && parsed.message.length > 0) {
      return parsed.message.join(' | ');
    }
    if (typeof parsed.message === 'string' && parsed.message.trim()) {
      return parsed.message;
    }
  } catch {
    // Keep fallback.
  }

  return fallback;
}
