'use client';

import Link from 'next/link';
import { KeyboardEvent, useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PageToolbar } from '@/components/ui/page-toolbar';
import { Select } from '@/components/ui/select';
import { StateBlock } from '@/components/ui/state-block';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { apiGet, apiPatch } from '@/lib/api';
import { formatMaybeMoney, useAppSettings } from '@/lib/app-settings';
import { exportRowsToCsv } from '@/lib/export';
import { buildMockReportRows } from '@/lib/mock-data';
import { ReportConfig } from '@/lib/types';

type ReportPageProps = {
  report: ReportConfig;
};

type ReportState = {
  rows: Array<Record<string, unknown>>;
  totals: Record<string, unknown> | null;
  comparison: {
    metrics: Record<
      string,
      {
        current: number;
        previous: number;
        difference: number;
        changePercent: number | null;
        direction: 'UP' | 'DOWN' | 'FLAT';
      }
    >;
  } | null;
  period: { from: string | null; to: string | null } | null;
  comparisonPeriod: { from: string | null; to: string | null } | null;
  error: string | null;
  loading: boolean;
};

type ThresholdDraft = {
  low: string;
  high: string;
};

type MaterialFiltersResponse = {
  categories?: Array<{
    id: string;
    name: string;
    code?: string | null;
    label?: string | null;
  }>;
  origins?: string[];
};

export function ReportPage({ report }: ReportPageProps) {
  const appSettings = useAppSettings();
  const [searchInput, setSearchInput] = useState('');
  const [state, setState] = useState<ReportState>({
    rows: [],
    totals: null,
    comparison: null,
    period: null,
    comparisonPeriod: null,
    error: null,
    loading: true,
  });
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [thresholdDrafts, setThresholdDrafts] = useState<Record<string, ThresholdDraft>>({});
  const [savingThresholdRows, setSavingThresholdRows] = useState<string[]>([]);
  const [thresholdMessage, setThresholdMessage] = useState<{
    tone: 'success' | 'danger';
    text: string;
  } | null>(null);
  const [reloadSeed, setReloadSeed] = useState(0);
  const [productCategoryId, setProductCategoryId] = useState('');
  const [productOrigin, setProductOrigin] = useState('');
  const [materialFilterOptions, setMaterialFilterOptions] = useState<{
    categories: Array<{ id: string; label: string }>;
    origins: string[];
  }>({
    categories: [],
    origins: [],
  });
  const [materialFiltersLoading, setMaterialFiltersLoading] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [compareDateFrom, setCompareDateFrom] = useState('');
  const [compareDateTo, setCompareDateTo] = useState('');
  const [appliedFilters, setAppliedFilters] = useState({
    query: '',
    productCategoryId: '',
    productOrigin: '',
    dateFrom: '',
    dateTo: '',
    compareDateFrom: '',
    compareDateTo: '',
  });

  function applyFilters() {
    setAppliedFilters({
      query: searchInput.trim(),
      productCategoryId,
      productOrigin,
      dateFrom,
      dateTo,
      compareDateFrom,
      compareDateTo,
    });
  }

  function resetFilters() {
    setSearchInput('');
    setProductCategoryId('');
    setProductOrigin('');
    setDateFrom('');
    setDateTo('');
    setCompareDateFrom('');
    setCompareDateTo('');
    setAppliedFilters({
      query: '',
      productCategoryId: '',
      productOrigin: '',
      dateFrom: '',
      dateTo: '',
      compareDateFrom: '',
      compareDateTo: '',
    });
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') {
      return;
    }

    event.preventDefault();
    applyFilters();
  }

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        setState((current) => ({ ...current, loading: true, error: null }));
        const params = new URLSearchParams();
        if (appliedFilters.query) {
          params.set('search', appliedFilters.query);
        }
        const supportsMaterialFilters =
          report.key === 'inventory-balances' ||
          report.key === 'quantity-alerts' ||
          report.key === 'stock-ledger';
        if (supportsMaterialFilters && appliedFilters.productCategoryId) {
          params.set('productCategoryId', appliedFilters.productCategoryId);
        }
        if (supportsMaterialFilters && appliedFilters.productOrigin) {
          params.set('productOrigin', appliedFilters.productOrigin);
        }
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

        const payload = await apiGet<{
          data?: Array<Record<string, unknown>>;
          totals?: Record<string, unknown>;
          comparison?: {
            metrics: Record<
              string,
              {
                current: number;
                previous: number;
                difference: number;
                changePercent: number | null;
                direction: 'UP' | 'DOWN' | 'FLAT';
              }
            >;
          };
          period?: { from: string | null; to: string | null };
          comparisonPeriod?: { from: string | null; to: string | null };
        }>(`${report.apiPath}${params.toString() ? `?${params.toString()}` : ''}`);

        if (!active) {
          return;
        }

        const rows = payload.data ?? [];
        setState({
          rows,
          totals: payload.totals ?? null,
          comparison: payload.comparison ?? null,
          period: payload.period ?? null,
          comparisonPeriod: payload.comparisonPeriod ?? null,
          error: null,
          loading: false,
        });
        setSelectedRowKeys(rows.map((row, index) => buildRowKey(report.key, row, index)));
        setThresholdDrafts((current) =>
          report.key === 'quantity-alerts' ? buildThresholdDrafts(report.key, rows, current) : {},
        );
      } catch {
        if (!active) {
          return;
        }

        const rows = buildMockReportRows(report);
        setState({
          rows,
          totals: null,
          comparison: null,
          period: null,
          comparisonPeriod: null,
          error: 'تعذر تحميل التقرير من الخادم، لذلك يتم عرض بيانات تجريبية حتى تشغيل الـ backend والـ database.',
          loading: false,
        });
        setSelectedRowKeys(rows.map((row, index) => buildRowKey(report.key, row, index)));
        setThresholdDrafts((current) =>
          report.key === 'quantity-alerts' ? buildThresholdDrafts(report.key, rows, current) : {},
        );
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [
    appliedFilters,
    reloadSeed,
    report.apiPath,
    report.key,
  ]);

  useEffect(() => {
    const supportsMaterialFilters =
      report.key === 'inventory-balances' ||
      report.key === 'quantity-alerts' ||
      report.key === 'stock-ledger';

    if (!supportsMaterialFilters) {
      setProductCategoryId('');
      setProductOrigin('');
      setMaterialFilterOptions({ categories: [], origins: [] });
      return;
    }

    let active = true;
    setMaterialFiltersLoading(true);

    async function loadMaterialFilters() {
      try {
        const payload = await apiGet<MaterialFiltersResponse>('/reports/material-filters');
        if (!active) {
          return;
        }

        const categories = (payload.categories ?? []).map((item) => ({
          id: item.id,
          label: item.label?.trim() || [item.name, item.code].filter(Boolean).join(' - '),
        }));
        const origins = (payload.origins ?? []).map((item) => item.trim()).filter((item) => item.length > 0);

        setMaterialFilterOptions({
          categories,
          origins,
        });
      } catch {
        if (!active) {
          return;
        }
        setMaterialFilterOptions({ categories: [], origins: [] });
      } finally {
        if (active) {
          setMaterialFiltersLoading(false);
        }
      }
    }

    void loadMaterialFilters();

    return () => {
      active = false;
    };
  }, [report.key]);

  const rowKeys = useMemo(
    () => state.rows.map((row, index) => buildRowKey(report.key, row, index)),
    [report.key, state.rows],
  );
  const allSelected = rowKeys.length > 0 && rowKeys.every((key) => selectedRowKeys.includes(key));
  const selectedRows = useMemo(
    () =>
      state.rows.filter((row, index) =>
        selectedRowKeys.includes(buildRowKey(report.key, row, index)),
      ),
    [report.key, selectedRowKeys, state.rows],
  );
  const selectedQty = selectedRows.reduce((sum, row) => sum + Number(row.qtyOnHand ?? 0), 0);
  const selectedValue = selectedRows.reduce((sum, row) => sum + Number(row.inventoryValue ?? 0), 0);
  const isMaterialReport =
    report.key === 'inventory-balances' ||
    report.key === 'quantity-alerts' ||
    report.key === 'stock-ledger';
  const isInventoryReport = report.key === 'inventory-balances';
  const isQuantityAlertsReport = report.key === 'quantity-alerts';
  const isBalanceReport = report.key === 'supplier-balances' || report.key === 'customer-balances';
  const isCashBalanceReport = report.key === 'cash-balances';
  const balanceTotal = Number(state.totals?.outstandingAmount ?? 0);
  const cashBalanceTotal = Number(state.totals?.currentAmount ?? 0);
  const lowAlertsCount = Number(state.totals?.lowCount ?? 0);
  const highAlertsCount = Number(state.totals?.highCount ?? 0);
  const totalAlertsCount = Number(state.totals?.totalAlerts ?? 0);
  const hasActionsColumn = isBalanceReport || isCashBalanceReport || isQuantityAlertsReport;
  const comparisonMetrics = Object.entries(state.comparison?.metrics ?? {});
  const tableColSpan =
    report.columns.length + (isInventoryReport ? 1 : 0) + (hasActionsColumn ? 1 : 0);

  function toggleAllRows() {
    setSelectedRowKeys(allSelected ? [] : rowKeys);
  }

  function toggleRowSelection(rowKey: string) {
    setSelectedRowKeys((current) =>
      current.includes(rowKey) ? current.filter((item) => item !== rowKey) : [...current, rowKey],
    );
  }

  function updateThresholdDraft(
    row: Record<string, unknown>,
    rowKey: string,
    field: keyof ThresholdDraft,
    value: string,
  ) {
    setThresholdDrafts((current) => {
      const fallbackLow = String(Math.max(0, Number(row.lowThreshold ?? 0)));
      const fallbackHigh = String(
        Math.max(Number(fallbackLow) + 1, Number(row.highThreshold ?? Number(fallbackLow) + 1)),
      );
      const currentDraft = current[rowKey] ?? { low: fallbackLow, high: fallbackHigh };

      return { ...current, [rowKey]: { ...currentDraft, [field]: value } };
    });
    setThresholdMessage(null);
  }

  async function approveThresholdDraft(row: Record<string, unknown>, rowKey: string) {
    const productId = String(row.productId ?? '');
    const storageLocationId = String(row.storageLocationId ?? '');
    if (!productId || !storageLocationId) {
      setThresholdMessage({ tone: 'danger', text: 'تعذر تحديد المادة أو الموقع لهذا السطر.' });
      return;
    }

    const lowValue = Number(
      thresholdDrafts[rowKey]?.low ?? String(Math.max(0, Number(row.lowThreshold ?? 0))),
    );
    const highValue = Number(
      thresholdDrafts[rowKey]?.high ??
        String(Math.max(lowValue + 1, Number(row.highThreshold ?? lowValue + 1))),
    );

    if (!Number.isInteger(lowValue) || lowValue < 0) {
      setThresholdMessage({ tone: 'danger', text: 'قيمة الحد الأدنى غير صالحة.' });
      return;
    }

    if (!Number.isInteger(highValue) || highValue < lowValue + 1) {
      setThresholdMessage({
        tone: 'danger',
        text: `قيمة الحد الأعلى غير صالحة. يجب أن تكون على الأقل ${lowValue + 1}.`,
      });
      return;
    }

    setSavingThresholdRows((current) => (current.includes(rowKey) ? current : [...current, rowKey]));
    setThresholdMessage(null);
    try {
      await apiPatch('/reports/quantity-alerts/thresholds', {
        productId,
        storageLocationId,
        lowThreshold: lowValue,
        highThreshold: highValue,
      });

      setThresholdMessage({ tone: 'success', text: 'تم اعتماد الحد الأدنى والحد الأعلى بنجاح.' });
      setReloadSeed((current) => current + 1);
    } catch (error) {
      setThresholdMessage({
        tone: 'danger',
        text: extractApiErrorMessage(error, 'تعذر اعتماد حدود التنبيه لهذه المادة.'),
      });
    } finally {
      setSavingThresholdRows((current) => current.filter((item) => item !== rowKey));
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{report.label}</CardTitle>
          <CardDescription>{report.description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isInventoryReport ? (
            <div className="grid gap-3 md:grid-cols-3">
              <Card className="border-border/70">
                <CardContent className="space-y-1 p-4">
                  <div className="text-sm text-muted">إجمالي المواد الظاهرة</div>
                  <div className="text-2xl font-bold">{state.rows.length}</div>
                </CardContent>
              </Card>
              <Card className="border-border/70">
                <CardContent className="space-y-1 p-4">
                  <div className="text-sm text-muted">إجمالي العدد المحدد</div>
                  <div className="text-2xl font-bold">{selectedQty}</div>
                </CardContent>
              </Card>
              <Card className="border-border/70">
                <CardContent className="space-y-1 p-4">
                  <div className="text-sm text-muted">القيمة الكلية المحددة</div>
                  <div className="text-2xl font-bold">
                    {formatMaybeMoney(
                      selectedRowKeys.length > 0
                        ? selectedValue
                        : Number(state.totals?.inventoryValue ?? 0),
                      'inventoryValue',
                      appSettings,
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          ) : null}

          {isBalanceReport ? (
            <div className="grid gap-3 md:grid-cols-2">
              <Card className="border-border/70">
                <CardContent className="space-y-1 p-4">
                  <div className="text-sm text-muted">
                    {report.key === 'supplier-balances'
                      ? 'إجمالي الدين المستحق على المنشأة'
                      : 'إجمالي الذمم المستحقة لك'}
                  </div>
                  <div className="text-2xl font-bold">
                    {formatMaybeMoney(balanceTotal, 'outstandingAmount', appSettings)}
                  </div>
                </CardContent>
              </Card>
              <Card className="border-border/70">
                <CardContent className="space-y-1 p-4">
                  <div className="text-sm text-muted">عدد السجلات الظاهرة</div>
                  <div className="text-2xl font-bold">{state.rows.length}</div>
                </CardContent>
              </Card>
            </div>
          ) : null}

          {isQuantityAlertsReport ? (
            <div className="grid gap-3 md:grid-cols-3">
              <Card className="border-border/70">
                <CardContent className="space-y-1 p-4">
                  <div className="text-sm text-muted">إجمالي التنبيهات</div>
                  <div className="text-2xl font-bold">{totalAlertsCount}</div>
                </CardContent>
              </Card>
              <Card className="border-border/70">
                <CardContent className="space-y-1 p-4">
                  <div className="text-sm text-muted">تنبيهات النقص</div>
                  <div className="text-2xl font-bold text-danger">{lowAlertsCount}</div>
                </CardContent>
              </Card>
              <Card className="border-border/70">
                <CardContent className="space-y-1 p-4">
                  <div className="text-sm text-muted">تنبيهات الفائض</div>
                  <div className="text-2xl font-bold">{highAlertsCount}</div>
                </CardContent>
              </Card>
            </div>
          ) : null}

          {isCashBalanceReport ? (
            <div className="grid gap-3 md:grid-cols-2">
              <Card className="border-border/70">
                <CardContent className="space-y-1 p-4">
                  <div className="text-sm text-muted">إجمالي الرصيد النقدي</div>
                  <div className="text-2xl font-bold">
                    {formatMaybeMoney(cashBalanceTotal, 'currentAmount', appSettings)}
                  </div>
                </CardContent>
              </Card>
              <Card className="border-border/70">
                <CardContent className="space-y-1 p-4">
                  <div className="text-sm text-muted">عدد الحافظات الظاهرة</div>
                  <div className="text-2xl font-bold">{state.rows.length}</div>
                </CardContent>
              </Card>
            </div>
          ) : null}

          <PageToolbar>
            {isMaterialReport ? (
              <div className="grid flex-1 gap-2 md:grid-cols-3">
                <Input
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder={report.searchPlaceholder}
                />
                <Select
                  value={productCategoryId}
                  onChange={(event) => setProductCategoryId(event.target.value)}
                  disabled={materialFiltersLoading}
                >
                  <option value="">{materialFiltersLoading ? 'جار تحميل الأصناف...' : 'كل الأصناف'}</option>
                  {materialFilterOptions.categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.label}
                    </option>
                  ))}
                </Select>
                <Select
                  value={productOrigin}
                  onChange={(event) => setProductOrigin(event.target.value)}
                  disabled={materialFiltersLoading}
                >
                  <option value="">{materialFiltersLoading ? 'جار تحميل المناشئ...' : 'كل المناشئ'}</option>
                  {materialFilterOptions.origins.map((origin) => (
                    <option key={origin} value={origin}>
                      {origin}
                    </option>
                  ))}
                </Select>
              </div>
            ) : (
              <div className="flex-1">
                <Input
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder={report.searchPlaceholder}
                />
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={applyFilters}>
                تطبيق الفلاتر
              </Button>
              <Button
                variant="outline"
                onClick={resetFilters}
              >
                مسح الفلاتر
              </Button>
              {report.exportable ? (
                <Button variant="outline" onClick={() => exportRowsToCsv(report.key, state.rows)}>
                  تصدير CSV
                </Button>
              ) : null}
              <Button variant="outline" onClick={() => window.print()}>
                طباعة
              </Button>
            </div>
          </PageToolbar>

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

          {state.error ? (
            <StateBlock title="التقرير غير متاح حاليًا" description={state.error} tone="warning" />
          ) : null}

          {isQuantityAlertsReport && thresholdMessage ? (
            <StateBlock
              title={thresholdMessage.tone === 'success' ? 'تم التنفيذ' : 'تعذر التنفيذ'}
              description={thresholdMessage.text}
              tone={thresholdMessage.tone === 'success' ? 'success' : 'danger'}
            />
          ) : null}

          {comparisonMetrics.length > 0 ? (
            <Card className="border-border/70">
              <CardHeader>
                <CardTitle>تحليل مقارن</CardTitle>
                <CardDescription>
                  الفترة الحالية: {formatPeriodLabel(state.period)} | فترة المقارنة: {formatPeriodLabel(state.comparisonPeriod)}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                  {comparisonMetrics.map(([metricKey, metric]) => {
                    const toneClass =
                      metric.direction === 'UP'
                        ? 'text-success'
                        : metric.direction === 'DOWN'
                          ? 'text-danger'
                          : 'text-foreground';

                    return (
                      <Card key={metricKey} className="border-border/70">
                        <CardContent className="space-y-1 p-4">
                          <div className="text-sm text-muted">{resolveMetricLabel(report, metricKey)}</div>
                          <div className="text-sm">
                            الحالي: {formatMaybeMoney(metric.current, metricKey, appSettings)}
                          </div>
                          <div className="text-sm text-muted">
                            السابق: {formatMaybeMoney(metric.previous, metricKey, appSettings)}
                          </div>
                          <div className={`text-sm font-semibold ${toneClass}`}>
                            الفرق: {formatMaybeMoney(metric.difference, metricKey, appSettings)}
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

          <TableWrapper>
            <Table>
              <THead>
                <TR>
                  {isInventoryReport ? (
                    <TH className="w-16 text-center">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={toggleAllRows}
                        aria-label="تحديد كل المواد"
                      />
                    </TH>
                  ) : null}
                  {report.columns.map((column) => (
                    <TH key={column.key}>{column.label}</TH>
                  ))}
                  {isBalanceReport || isCashBalanceReport ? <TH>الإجراءات</TH> : null}
                  {isQuantityAlertsReport ? <TH>الضبط</TH> : null}
                </TR>
              </THead>
              <TBody>
                {state.loading ? (
                  <TR>
                    <TD colSpan={tableColSpan}>
                      <div className="py-6 text-center text-sm text-muted">جارٍ تحميل التقرير...</div>
                    </TD>
                  </TR>
                ) : state.rows.length === 0 ? (
                  <TR>
                    <TD colSpan={tableColSpan}>
                      <div className="py-6 text-center text-sm text-muted">
                        لا توجد بيانات متاحة لهذا التقرير ضمن البيئة الحالية.
                      </div>
                    </TD>
                  </TR>
                ) : (
                  state.rows.map((row, index) => {
                    const rowKey = buildRowKey(report.key, row, index);

                    return (
                      <TR key={rowKey}>
                          {isInventoryReport ? (
                            <TD className="text-center">
                              <input
                                type="checkbox"
                                checked={selectedRowKeys.includes(rowKey)}
                                onChange={() => toggleRowSelection(rowKey)}
                                aria-label={`تحديد ${String(row.productName ?? row.productId ?? index)}`}
                              />
                            </TD>
                          ) : null}
                          {report.columns.map((column) => (
                            <TD key={column.key}>
                              {isQuantityAlertsReport && column.key === 'lowThreshold' ? (
                                <Input
                                  className="h-9 min-w-24"
                                  type="number"
                                  min={0}
                                  step={1}
                                  value={thresholdDrafts[rowKey]?.low ?? String(row.lowThreshold ?? 0)}
                                  onChange={(event) =>
                                    updateThresholdDraft(row, rowKey, 'low', event.target.value)
                                  }
                                  disabled={savingThresholdRows.includes(rowKey)}
                                  aria-label="حد النقص لهذا السطر"
                                />
                              ) : isQuantityAlertsReport && column.key === 'highThreshold' ? (
                                <Input
                                  className="h-9 min-w-24"
                                  type="number"
                                  min={1}
                                  step={1}
                                  value={thresholdDrafts[rowKey]?.high ?? String(row.highThreshold ?? 1)}
                                  onChange={(event) =>
                                    updateThresholdDraft(row, rowKey, 'high', event.target.value)
                                  }
                                  disabled={savingThresholdRows.includes(rowKey)}
                                  aria-label="حد الفائض لهذا السطر"
                                />
                              ) : column.isStatus ? (
                                <StatusBadge value={(row[column.key] as never) ?? 'DRAFT'} />
                              ) : (
                                formatReportCellValue(row[column.key], column.key, appSettings)
                              )}
                            </TD>
                          ))}
                          {isBalanceReport ? (
                            <TD>
                              <div className="flex flex-wrap gap-2 whitespace-nowrap">
                                <Link
                                  href={
                                    report.key === 'supplier-balances'
                                      ? `/master/suppliers/${row.supplierId}`
                                      : `/master/customers/${row.customerId}`
                                  }
                                >
                                  <Button variant="outline" size="sm">
                                    تفاصيل
                                  </Button>
                                </Link>
                              </div>
                            </TD>
                          ) : isCashBalanceReport ? (
                            <TD>
                              <Link href={`/master/cash-holders/${row.cashHolderId}`}>
                                <Button variant="outline" size="sm">
                                  تفاصيل
                                </Button>
                              </Link>
                            </TD>
                          ) : isQuantityAlertsReport ? (
                            <TD>
                              <div className="flex flex-wrap gap-2 whitespace-nowrap">
                                <Button
                                  size="sm"
                                  onClick={() => approveThresholdDraft(row, rowKey)}
                                  disabled={savingThresholdRows.includes(rowKey)}
                                >
                                  {savingThresholdRows.includes(rowKey) ? 'جارٍ الحفظ...' : 'حفظ حد هذا السطر'}
                                </Button>
                              </div>
                            </TD>
                          ) : null}
                      </TR>
                    );
                  })
                )}
              </TBody>
            </Table>
          </TableWrapper>
        </CardContent>
      </Card>
    </div>
  );
}

function buildRowKey(reportKey: string, row: Record<string, unknown>, index: number) {
  return String(
    row.id ??
      `${String(row.productId ?? row.productName ?? row.cashHolderId ?? 'row')}::${String(
        row.storageLocationId ?? row.locationName ?? row.cashHolderName ?? index,
      )}::${reportKey}`,
  );
}

function buildThresholdDrafts(
  reportKey: string,
  rows: Array<Record<string, unknown>>,
  previous: Record<string, ThresholdDraft>,
) {
  if (reportKey !== 'quantity-alerts') {
    return {};
  }

  return rows.reduce<Record<string, ThresholdDraft>>((accumulator, row, index) => {
    const rowKey = buildRowKey(reportKey, row, index);
    const previousLow = Number(previous[rowKey]?.low);
    const previousHigh = Number(previous[rowKey]?.high);
    const fallbackLow = Math.max(0, Number(row.lowThreshold ?? 0));
    const low = Number.isInteger(previousLow) && previousLow >= 0 ? previousLow : fallbackLow;
    const minimumHigh = low + 1;
    const fallbackHigh = Math.max(minimumHigh, Number(row.highThreshold ?? minimumHigh));
    const high =
      Number.isInteger(previousHigh) && previousHigh >= minimumHigh ? previousHigh : fallbackHigh;

    accumulator[rowKey] = {
      low: String(low),
      high: String(high),
    };
    return accumulator;
  }, {});
}

function formatReportCellValue(
  value: unknown,
  fieldKey: string,
  appSettings: Parameters<typeof formatMaybeMoney>[2],
) {
  if (typeof value === 'boolean') {
    return value ? 'نعم' : 'لا';
  }

  if (isDateLikeField(fieldKey) && typeof value === 'string') {
    const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value);
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleDateString('ar-SY', {
        timeZone: appSettings?.timezone || 'Asia/Damascus',
      });
    }
  }

  return formatMaybeMoney(value, fieldKey, appSettings);
}

function isDateLikeField(fieldKey: string) {
  return /(?:date|at|time)$/i.test(fieldKey);
}

function formatPeriodLabel(period: { from: string | null; to: string | null } | null) {
  if (!period) {
    return 'غير محددة';
  }

  const from = period.from ? new Date(period.from) : null;
  const to = period.to ? new Date(period.to) : null;
  const fromLabel = from && !Number.isNaN(from.getTime()) ? from.toLocaleDateString('ar-SY') : '-';
  const toLabel = to && !Number.isNaN(to.getTime()) ? to.toLocaleDateString('ar-SY') : '-';
  return `${fromLabel} -> ${toLabel}`;
}

function resolveMetricLabel(report: ReportConfig, metricKey: string) {
  const matchingColumn = report.columns.find((column) => column.key === metricKey);
  if (matchingColumn) {
    return matchingColumn.label;
  }

  const metricLabels: Record<string, string> = {
    qtyIn: 'وارد',
    qtyOut: 'صادر',
    netQty: 'صافي الكمية',
    lineValue: 'القيمة',
    total: 'الإجمالي',
    totalAmount: 'الإجمالي',
    cashAmount: 'النقدي',
    creditAmount: 'الآجل',
    outstandingAmount: 'المتبقي',
    invoicesCount: 'عدد الفواتير',
    receiptsCount: 'عدد السندات',
    settlementsCount: 'عدد التسويات',
    expectedCashAmount: 'المتوقع',
    actualCashAmount: 'الفعلي',
    cashDifferenceAmount: 'فرق النقد',
    DRAFT: 'مسودة',
    OPEN: 'مفتوح',
    IN_PROGRESS: 'قيد التنفيذ',
    CLOSED: 'مغلق',
    CANCELLED: 'ملغي',
  };

  if (metricLabels[metricKey]) {
    return metricLabels[metricKey];
  }

  return metricKey
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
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
    // Keep original error text.
  }

  return error.message;
}

