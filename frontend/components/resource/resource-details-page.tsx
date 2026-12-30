'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileText, HandCoins, ReceiptText, RotateCcw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageToolbar } from '@/components/ui/page-toolbar';
import { StateBlock } from '@/components/ui/state-block';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { apiDelete, apiGet, apiPost } from '@/lib/api';
import { AppSettingsSummary, formatMaybeMoney, resolveAssetUrl, useAppSettings } from '@/lib/app-settings';
import { formatDisplayValue } from '@/lib/display-value';
import { exportRowsToCsv } from '@/lib/export';
import { buildMockList } from '@/lib/mock-data';
import { canAccess, loadPermissionMap } from '@/lib/permissions';
import { getLineFieldLabel, loadReferenceLabelMaps } from '@/lib/reference-display';
import { ResourceConfig, StatusValue } from '@/lib/types';

type ResourceDetailsPageProps = {
  resource: ResourceConfig;
  id: string;
};

type RelatedSection = {
  title: string;
  rows: Array<Record<string, unknown>>;
};

type PartySummaryMetric = {
  key: string;
  label: string;
  amount: number;
  fieldKey: string;
  count: number;
  countLabel: string;
};

type PartySummary = {
  title: string;
  metrics: PartySummaryMetric[];
};

export function ResourceDetailsPage({ resource, id }: ResourceDetailsPageProps) {
  const router = useRouter();
  const [record, setRecord] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ title: string; description: string } | null>(null);
  const [actionLoading, setActionLoading] = useState<'approve' | 'cancel' | 'delete' | null>(null);
  const [referenceMaps, setReferenceMaps] = useState<Record<string, Record<string, string>>>({});
  const permissionMap = loadPermissionMap();
  const permissionPrefix = resource.permissionPrefix ?? resource.key;
  const appSettings = useAppSettings();
  const supportsStyledInvoicePrint =
    resource.key === 'purchase-invoices' || resource.key === 'sales-invoices';

  useEffect(() => {
    let active = true;

    const loadReferences = async () => {
      const maps = await loadReferenceLabelMaps(resource);
      if (active) {
        setReferenceMaps(maps);
      }
    };

    void loadReferences();

    return () => {
      active = false;
    };
  }, [resource]);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await apiGet<Record<string, unknown>>(`${resource.apiPath}/${id}`);
        if (active) {
          setRecord(response);
        }
      } catch (caught) {
        if (active) {
          setRecord(shouldUseMockFallback(caught) ? buildMockList(resource).data[0] ?? null : null);
          setError({
            title: resolveDetailsErrorTitle(caught),
            description: getApiErrorMessage(caught, 'تعذر جلب التفاصيل من الخادم.'),
          });
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void load();

    return () => {
      active = false;
    };
  }, [id, resource]);

  async function reloadRecord() {
    const response = await apiGet<Record<string, unknown>>(`${resource.apiPath}/${id}`);
    setRecord(response);
    return response;
  }

  async function handleAction(action: 'approve' | 'cancel') {
    const confirmed =
      typeof window === 'undefined'
        ? true
        : window.confirm(action === 'approve' ? 'هل تريد اعتماد هذا المستند؟' : 'هل تريد إلغاء هذا المستند؟');

    if (!confirmed) {
      return;
    }

    try {
      setError(null);
      setActionLoading(action);
      await apiPost(`${resource.apiPath}/${id}/${action}`);
      await reloadRecord();
    } catch (caught) {
      setError({
        title: action === 'approve' ? 'تعذر اعتماد المستند' : 'تعذر إلغاء المستند',
        description: getApiErrorMessage(caught, 'تعذر تنفيذ العملية على الخادم.'),
      });
    } finally {
      setActionLoading(null);
    }
  }

  async function handleDelete() {
    const confirmed =
      typeof window === 'undefined'
        ? true
        : window.confirm('هل تريد حذف هذا السجل؟ لا يمكن التراجع بسهولة بعد هذه الخطوة.');

    if (!confirmed) {
      return;
    }

    try {
      setError(null);
      setActionLoading('delete');
      await apiDelete(`${resource.apiPath}/${id}`);
      router.push(resource.path);
    } catch (caught) {
      setError({
        title: 'تعذر حذف السجل',
        description: getApiErrorMessage(caught, 'تعذر حذف السجل من الخادم.'),
      });
    } finally {
      setActionLoading(null);
    }
  }

  function handlePrint() {
    if (supportsStyledInvoicePrint && headerRecord) {
      const printHtml = buildInvoicePrintHtml({
        resource,
        headerRecord,
        lines,
        referenceMaps,
        appSettings,
        mode: 'print',
      });
      const popup = window.open('', '_blank', 'width=1200,height=900');
      if (!popup) {
        window.print();
        return;
      }

      popup.document.open();
      popup.document.write(printHtml);
      popup.document.close();
      return;
    }

    window.print();
  }

  function handleInvoiceImagePreview() {
    if (!supportsStyledInvoicePrint || !headerRecord) {
      return;
    }

    const previewHtml = buildInvoicePrintHtml({
      resource,
      headerRecord,
      lines,
      referenceMaps,
      appSettings,
      mode: 'preview',
    });
    const popup = window.open('', '_blank', 'width=1280,height=960');
    if (!popup) {
      setError({
        title: 'تعذر فتح صورة الفاتورة',
        description: 'اسمح للنوافذ المنبثقة من المتصفح حتى تظهر صورة الفاتورة.',
      });
      return;
    }

    popup.document.open();
    popup.document.write(previewHtml);
    popup.document.close();
  }

  const headerRecord = getHeaderRecord(record);
  const relatedSections = Array.isArray((record as Record<string, unknown> | null)?.relatedSections)
    ? ((record as Record<string, unknown>).relatedSections as RelatedSection[])
    : [];
  const lines =
    Array.isArray((record as Record<string, unknown> | null)?.lines) &&
    ((record as Record<string, unknown>).lines as Array<Record<string, unknown>>).length > 0
      ? (((record as Record<string, unknown>).lines as Array<Record<string, unknown>>))
      : [];
  const lineColumns = getLineColumns(resource, lines);
  const partySummary = isCompactPartyDetails(resource)
    ? buildPartySummary(resource.key, headerRecord, relatedSections)
    : null;
  return (
    <Card className="overflow-hidden">
      <CardHeader>
        <CardTitle>تفاصيل {resource.singularLabel}</CardTitle>
        <CardDescription>عرض سريع للحالة والحقول الأساسية مع الإجراءات التشغيلية.</CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        <PageToolbar>
          <div className="text-sm text-muted">صفحة مناسبة للمراجعة السريعة والطباعة عند الحاجة.</div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={handlePrint}>
              طباعة
            </Button>
            {supportsStyledInvoicePrint ? (
              <Button variant="secondary" onClick={handleInvoiceImagePreview}>
                صورة الفاتورة
              </Button>
            ) : null}
            <Button variant="outline" onClick={() => exportRowsToCsv(`${resource.key}-${id}`, record ? [record] : [])}>
              تصدير CSV
            </Button>
          </div>
        </PageToolbar>

        {error ? <StateBlock title={error.title} description={error.description} tone="warning" /> : null}

        {loading ? (
          <StateBlock title="جار التحميل" description="يتم الآن تجهيز تفاصيل السجل." />
        ) : (
          <div className="space-y-5">
            {typeof headerRecord?.outstandingAmount !== 'undefined' ? (
              <div className="rounded-2xl border border-border bg-accent-soft/10 px-4 py-4">
                <div className="text-xs font-bold text-muted">الرصيد الإجمالي المستحق</div>
                <div className="mt-2 text-2xl font-bold text-foreground">
                  {formatDisplayValue({
                    resource,
                    row: headerRecord,
                    value: headerRecord.outstandingAmount,
                    fieldKey: 'outstandingAmount',
                    referenceMaps,
                    appSettings,
                  })}
                </div>
              </div>
            ) : null}

            {partySummary ? (
              <div id="party-summary" className="rounded-2xl border border-border bg-accent-soft/15 px-4 py-4">
                <div className="text-sm font-bold text-foreground">{partySummary.title}</div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {partySummary.metrics.map((metric) => (
                    <div key={metric.key} className="rounded-xl border border-border/70 bg-card/95 px-3 py-3">
                      <div className="text-xs font-bold text-muted">{metric.label}</div>
                      <div className="mt-2 text-xl font-bold text-foreground">
                        {formatMaybeMoney(metric.amount, metric.fieldKey, appSettings)}
                      </div>
                      <div className="mt-1 text-xs text-muted">
                        {metric.countLabel}: {metric.count}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 print:grid-cols-2">
              {(resource.detailFields ?? resource.columns).map((field) => (
                <div key={field.key} className="rounded-2xl border border-border bg-accent-soft/10 px-4 py-4">
                  <div className="text-xs font-bold text-muted">{field.label}</div>
                  <div className="mt-2 text-sm text-foreground">
                    {field.isStatus ? (
                      <StatusBadge value={normalizeStatus(headerRecord?.[field.key])} />
                    ) : (
                      formatDisplayValue({
                        resource,
                        row: headerRecord,
                        value: headerRecord?.[field.key],
                        fieldKey: field.key,
                        referenceMaps,
                        appSettings,
                      })
                    )}
                  </div>
                </div>
              ))}
            </div>

            {lines.length > 0 && lineColumns.length > 0 ? (
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-foreground">البنود</h3>
                <TableWrapper className="bg-panel/95">
                  <Table className="min-w-[920px]">
                    <THead>
                      <TR>
                        {lineColumns.map((key) => (
                          <TH key={key}>{getLineFieldLabel(resource, key)}</TH>
                        ))}
                      </TR>
                    </THead>
                    <TBody>
                      {lines.map((line, index) => (
                        <TR key={index}>
                          {lineColumns.map((key) => (
                            <TD key={key}>
                              {getLineCellDisplayValue({
                                resource,
                                line,
                                lineIndex: index,
                                column: key,
                                referenceMaps,
                                appSettings,
                              })}
                            </TD>
                          ))}
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </TableWrapper>
              </div>
            ) : null}

            {relatedSections.length > 0 ? (
              isCompactPartyDetails(resource) ? (
                <div className="grid gap-4 md:grid-cols-2 print:grid-cols-2">
                  {relatedSections.map((section) =>
                    section.rows.length > 0 ? (
                      <Link
                        key={section.title}
                        href={getSectionTargetHref(section.title, resource.key, id, section.rows[0]?.detailUrl)}
                        className="block"
                      >
                        <Card className="border-border/80 bg-card/95 shadow-sm transition hover:border-primary/40 hover:bg-accent-soft/10">
                          <CardContent className="flex min-h-32 items-center gap-4 p-6">
                            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-accent-soft/15 text-primary">
                              {getSectionIcon(section.title)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-lg font-bold text-foreground">{section.title}</div>
                              <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted">
                                <span>عدد السجلات: {section.rows.length}</span>
                                <span>الإجمالي: {formatSectionTotal(section.rows, appSettings)}</span>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      </Link>
                    ) : null,
                  )}
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2 print:grid-cols-1">
                  {relatedSections.map((section) =>
                    section.rows.length > 0 ? (
                      <Card key={section.title} className="border-border/80 bg-card/95 shadow-sm">
                        <CardHeader className="pb-3">
                          <CardTitle className="text-base">{section.title}</CardTitle>
                          <CardDescription>{getSectionDescription(section.title)}</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          <TableWrapper className="bg-panel/95">
                            <Table className="min-w-[760px]">
                              <THead>
                                <TR>
                                  {getSectionColumns(section.rows[0]).map((key) => (
                                    <TH key={key}>{getRelatedFieldLabel(key)}</TH>
                                  ))}
                                  <TH>الإجراءات</TH>
                                </TR>
                              </THead>
                              <TBody>
                                {section.rows.map((row, index) => (
                                  <TR key={`${section.title}-${index}`}>
                                    {getSectionColumns(section.rows[0]).map((key) => (
                                      <TD key={key}>
                                        {key === 'status' || key === 'paymentStatus' ? (
                                          <StatusBadge value={normalizeStatus(row[key])} />
                                        ) : (key === 'documentNo' || key === 'previewLabel') &&
                                          typeof row.detailUrl === 'string' ? (
                                          <Link href={String(row.detailUrl)} className="font-semibold text-primary hover:underline">
                                            {String(row[key] ?? '-')}
                                          </Link>
                                        ) : (
                                          formatDisplayValue({
                                            resource,
                                            row,
                                            value: row[key],
                                            fieldKey: key,
                                            referenceMaps,
                                            appSettings,
                                          })
                                        )}
                                      </TD>
                                    ))}
                                    <TD>
                                      {typeof row.detailUrl === 'string' ? (
                                        <Link href={String(row.detailUrl)}>
                                          <Button variant="outline" size="sm">
                                            تفاصيل
                                          </Button>
                                        </Link>
                                      ) : (
                                        '-'
                                      )}
                                    </TD>
                                  </TR>
                                ))}
                              </TBody>
                            </Table>
                          </TableWrapper>
                        </CardContent>
                      </Card>
                    ) : null,
                  )}
                </div>
              )
            ) : null}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-3 print:hidden">
          <Link href={resource.path}>
            <Button variant="outline">العودة للقائمة</Button>
          </Link>

          {resource.type === 'master' ? (
            <>
              <Link href={`${resource.path}/${id}/edit`}>
                <Button variant="secondary">تعديل</Button>
              </Link>
              <Button variant="danger" loading={actionLoading === 'delete'} onClick={handleDelete}>
                حذف
              </Button>
            </>
          ) : null}

          {resource.actions?.includes('approve') && canAccess(permissionMap, permissionPrefix, 'approve') ? (
            <Button loading={actionLoading === 'approve'} onClick={() => handleAction('approve')}>
              اعتماد
            </Button>
          ) : null}

          {resource.actions?.includes('cancel') && canAccess(permissionMap, permissionPrefix, 'cancel') ? (
            <Button variant="danger" loading={actionLoading === 'cancel'} onClick={() => handleAction('cancel')}>
              إلغاء
            </Button>
          ) : null}

          {canAccess(permissionMap, permissionPrefix, 'create') ? (
            <Button variant="ghost" onClick={() => router.push(`${resource.path}/new`)}>
              إنشاء جديد
            </Button>
          ) : null}

          <Button variant="ghost" onClick={() => router.push(resource.path)}>
            رجوع سريع
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

type InvoicePrintInput = {
  resource: ResourceConfig;
  headerRecord: Record<string, unknown>;
  lines: Array<Record<string, unknown>>;
  referenceMaps: Record<string, Record<string, string>>;
  appSettings: AppSettingsSummary;
  mode?: 'print' | 'preview';
};

function buildInvoicePrintHtml(input: InvoicePrintInput) {
  const isPreviewMode = input.mode === 'preview';
  const isSalesInvoice = input.resource.key === 'sales-invoices';
  const partyFieldKey = isSalesInvoice ? 'customerId' : 'supplierId';
  const partyLabel = isSalesInvoice ? 'العميل' : 'المورد';
  const accentHex = normalizeInvoiceHexColor(input.appSettings.invoiceAccentColor);
  const accentRgb = hexToRgb(accentHex);
  const accentRgbCss = `${accentRgb.red}, ${accentRgb.green}, ${accentRgb.blue}`;
  const invoiceTitle = isSalesInvoice
    ? input.appSettings.salesInvoiceTitle?.trim() || 'فاتورة مبيعات'
    : input.appSettings.purchaseInvoiceTitle?.trim() || 'فاتورة شراء';
  const invoiceFooter = input.appSettings.invoiceFooter?.trim() || 'شكراً لتعاملكم معنا';
  const invoiceTerms = input.appSettings.invoiceTermsText?.trim() || '';
  const invoiceSignature = input.appSettings.invoiceSignatureText?.trim() || 'اعتماد المحاسب';
  const logoUrl = input.appSettings.invoiceShowLogo !== false ? resolveInvoiceLogoUrl(input.appSettings.logoUrl) : null;
  const showAddress = input.appSettings.invoiceShowAddress !== false;
  const showContact = input.appSettings.invoiceShowContact !== false;
  const contactItems = [
    showContact ? input.appSettings.supportPhone?.trim() : '',
    showContact ? input.appSettings.supportEmail?.trim() : '',
    showAddress ? input.appSettings.address?.trim() : '',
  ].filter((item): item is string => Boolean(item));

  const fieldValue = (fieldKey: string, value?: unknown) =>
    formatDisplayValue({
      resource: input.resource,
      row: input.headerRecord,
      value: value ?? input.headerRecord[fieldKey],
      fieldKey,
      referenceMaps: input.referenceMaps,
      appSettings: input.appSettings,
    });

  const documentNo = fieldValue('documentNo');
  const invoiceDateLabel =
    formatInvoiceEnglishDate(input.headerRecord.documentDate) ||
    formatInvoiceEnglishDate(input.headerRecord.postingDate) ||
    '-';
  const partyValue = fieldValue(partyFieldKey);
  const locationLabel = pickFirstDisplayValue(
    fieldValue('storageLocationId'),
    fieldValue('sourceLocationId'),
    getReadableInvoiceText(input.headerRecord.storageLocationName),
    getReadableInvoiceText(input.headerRecord.locationName),
  );
  const distributionTripLabel = fieldValue('distributionTripId');
  const vehicleLabel = fieldValue('vehicleId');
  const sourceLabel = isSalesInvoice
    ? hasDisplayValue(locationLabel)
      ? 'مستودع البيع'
      : 'مسار السيارة'
    : 'المستودع';
  const sourceValue =
    isSalesInvoice && !hasDisplayValue(locationLabel)
      ? [distributionTripLabel, vehicleLabel].filter(hasDisplayValue).join(' / ') || '-'
      : locationLabel;
  const paymentStatusLabel = getInvoiceStatusDisplayLabel(
    input.headerRecord.paymentStatus,
    fieldValue('paymentStatus'),
  );
  const paymentModeLabel = isSalesInvoice ? fieldValue('paymentMode') : fieldValue('paymentEntryMode');
  const cashHolderLabel = fieldValue('cashHolderId');
  const paymentMethodLabel = fieldValue('paymentMethodId');
  const dueDateLabel = fieldValue('dueDate');
  const supplierInvoiceNoLabel = fieldValue('supplierInvoiceNo');
  const subtotalAmount = formatMaybeMoney(
    input.headerRecord.subtotalAmount,
    'subtotalAmount',
    input.appSettings,
  );
  const discountAmount = formatMaybeMoney(
    input.headerRecord.discountAmount,
    'discountAmount',
    input.appSettings,
  );
  const taxAmount = formatMaybeMoney(input.headerRecord.taxAmount, 'taxAmount', input.appSettings);
  const totalAmount = formatMaybeMoney(input.headerRecord.totalAmount, 'totalAmount', input.appSettings);
  const settledAmount = formatMaybeMoney(
    input.headerRecord.settledAmount,
    'settledAmount',
    input.appSettings,
  );
  const outstandingAmount = formatMaybeMoney(
    input.headerRecord.outstandingAmount,
    'outstandingAmount',
    input.appSettings,
  );

  const notes = typeof input.headerRecord.notes === 'string' ? input.headerRecord.notes.trim() : '';
  const lineColumns = getInvoiceLineColumns(input.resource, input.lines);
  const tableHeaders = lineColumns
    .map((column) => `<th class="${getInvoiceColumnClass(column)}">${escapeHtml(getLineFieldLabel(input.resource, column))}</th>`)
    .join('');
  const tableRows = input.lines
    .map(
      (line, lineIndex) => `
        <tr>
          ${lineColumns
            .map((column) => {
              const normalizedValue = getLineCellDisplayValue({
                resource: input.resource,
                line,
                lineIndex,
                column,
                referenceMaps: input.referenceMaps,
                appSettings: input.appSettings,
              });
              return `<td class="${getInvoiceColumnClass(column)}">${escapeHtml(normalizedValue || '-')}</td>`;
            })
            .join('')}
        </tr>
      `,
    )
    .join('');
  const logoFallback = escapeHtml(input.appSettings.appName || 'WAREHOUSE OPS');
  const logoBlock = logoUrl
    ? `<div class="brand-mark"><img class="logo" src="${escapeHtml(logoUrl)}" alt="logo" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" /><span class="logo-fallback">${logoFallback}</span></div>`
    : `<div class="brand-mark"><span class="logo-fallback visible">${logoFallback}</span></div>`;
  const sheetDensityClass = input.lines.length >= 16 ? 'dense-lines' : '';
  const previewToolbar = isPreviewMode
    ? `
        <div class="preview-toolbar">
          <button type="button" onclick="window.print()">طباعة</button>
          <button type="button" onclick="window.close()">إغلاق</button>
        </div>
      `
    : '';
  const invoiceScript = isPreviewMode
    ? `
        <script>
          window.addEventListener('load', function () { window.focus(); });
        </script>
      `
    : `
        <script>
          window.addEventListener('load', function () {
            setTimeout(function () {
              window.focus();
              window.print();
            }, 280);
          });
          window.onafterprint = function () { window.close(); };
        </script>
      `;
  const discountNumeric = Math.abs(getNumericValue(input.headerRecord.discountAmount) ?? 0);
  const auxiliaryStatLabel = discountNumeric > 0 ? 'إجمالي الخصم' : 'الإجمالي';
  const auxiliaryStatValue = discountNumeric > 0 ? discountAmount : totalAmount;

  const renderInfoRows = (
    rows: Array<{ label: string; value: string; badge?: boolean; alwaysShow?: boolean }>,
  ) =>
    rows
      .filter((row) => row.alwaysShow || hasDisplayValue(row.value))
      .map(
        (row) => `
          <div class="info-row">
            <span class="info-icon">${escapeHtml(getInvoiceInfoIcon(row.label))}</span>
            <div class="info-label">${escapeHtml(row.label)}</div>
            <div class="info-value">
              ${row.badge ? `<span class="info-badge">${escapeHtml(row.value)}</span>` : escapeHtml(row.value)}
            </div>
          </div>
        `,
      )
      .join('');

  const documentRowsHtml = renderInfoRows([
    { label: 'رقم المستند', value: documentNo, alwaysShow: true },
    { label: 'التاريخ', value: invoiceDateLabel, alwaysShow: true },
    { label: 'الحافظة النقدية', value: cashHolderLabel },
    { label: 'رقم فاتورة المورد', value: supplierInvoiceNoLabel },
    { label: 'تاريخ الاستحقاق', value: dueDateLabel },
  ]);

  const operationalRowsHtml = isSalesInvoice
    ? renderInfoRows([
        { label: sourceLabel, value: sourceValue, alwaysShow: true },
        { label: 'وضع الدفع', value: paymentModeLabel, alwaysShow: true },
        { label: 'حالة السداد', value: paymentStatusLabel, badge: true, alwaysShow: true },
      ])
    : renderInfoRows([
        { label: sourceLabel, value: sourceValue, alwaysShow: true },
        { label: 'طريقة الدفع', value: paymentMethodLabel },
        { label: 'حالة السداد', value: paymentStatusLabel, badge: true, alwaysShow: true },
      ]);

  const notesPanelsHtml = [invoiceTerms, notes]
    .map((entry, index) =>
      entry
        ? `
            <div class="note-card">
              <div class="note-title">${index === 0 ? 'شروط وملاحظات عامة' : 'ملاحظات المستند'}</div>
              <div class="note-text">${escapeMultiline(entry)}</div>
            </div>
          `
        : '',
    )
    .filter(Boolean)
    .join('');

  const summaryRowsHtml = [
    { label: 'الإجمالي قبل الخصم', value: subtotalAmount },
    { label: 'الخصم', value: discountAmount },
    { label: 'الضريبة', value: taxAmount },
  ]
    .map(
      (row) => `
        <div class="summary-row">
          <span class="summary-label">${escapeHtml(row.label)}</span>
          <span class="summary-value">${escapeHtml(row.value)}</span>
        </div>
      `,
    )
    .join('');

  const contactRowsHtml =
    contactItems.length > 0
      ? contactItems
          .map(
            (item) => `
              <div class="contact-item">${escapeHtml(item)}</div>
            `,
          )
          .join('')
      : `
          <div class="contact-item">${escapeHtml(input.appSettings.appName || 'برنامج الصحيح للمحاسبة')}</div>
        `;

  return `
    <!doctype html>
    <html lang="ar" dir="rtl">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(invoiceTitle)} - ${escapeHtml(documentNo)}</title>
        <style>
          :root {
            --accent: ${accentHex};
            --accent-rgb: ${accentRgbCss};
          }
          @page { size: A4 portrait; margin: 0; }
          * { box-sizing: border-box; }
          body {
            margin: 0;
            padding: 12px 0;
            background:
              radial-gradient(circle at top right, rgba(var(--accent-rgb), 0.16), transparent 30%),
              linear-gradient(180deg, #fbf7f1, #f6efe4);
            color: #2f2418;
            font-family: "Dubai", "Cairo", "Noto Kufi Arabic", "Noto Sans Arabic", "Tahoma", "Arial", sans-serif;
            font-size: 12.8px;
            font-weight: 500;
            letter-spacing: 0;
            font-variant-numeric: tabular-nums;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          body.preview-mode { padding-top: 56px; }
          .preview-toolbar {
            position: fixed;
            top: 8px;
            left: 50%;
            z-index: 20;
            display: flex;
            gap: 10px;
            transform: translateX(-50%);
            border: 1px solid rgba(var(--accent-rgb), 0.18);
            border-radius: 999px;
            background: rgba(255,255,255,0.92);
            box-shadow: 0 12px 34px rgba(60, 45, 25, 0.18);
            padding: 6px;
            backdrop-filter: blur(14px);
          }
          .preview-toolbar button {
            border: 0;
            border-radius: 999px;
            background: rgba(var(--accent-rgb), 0.1);
            color: var(--accent);
            cursor: pointer;
            font: inherit;
            font-size: 13px;
            font-weight: 800;
            padding: 8px 18px;
          }
          .preview-toolbar button:first-child {
            background: var(--accent);
            color: #fff;
          }
          #sheet {
            position: relative;
            overflow: hidden;
            width: 210mm;
            min-height: 297mm;
            max-width: calc(100vw - 10px);
            margin: 0 auto;
            display: flex;
            flex-direction: column;
            border-radius: 0;
            border: 1px solid rgba(var(--accent-rgb), 0.12);
            background:
              radial-gradient(ellipse at 100% 0%, rgba(var(--accent-rgb), 0.08), transparent 32%),
              linear-gradient(180deg, rgba(255,255,255,0.98), rgba(252,247,240,0.98));
            box-shadow: 0 18px 42px rgba(60, 45, 25, 0.12);
            padding: 5mm 7mm 4mm;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          #sheet::before {
            content: "";
            position: absolute;
            inset: 0;
            background:
              repeating-radial-gradient(ellipse at 100% 0%, rgba(var(--accent-rgb), 0.1) 0 0.35mm, transparent 0.45mm 2.4mm),
              radial-gradient(ellipse at 100% 42%, rgba(var(--accent-rgb), 0.05), transparent 55mm);
            opacity: 0.45;
            pointer-events: none;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          #sheet > * {
            position: relative;
            z-index: 1;
          }
          .hero {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 6mm;
            min-height: 32mm;
            padding-bottom: 2.2mm;
            border-bottom: 1px solid rgba(var(--accent-rgb), 0.14);
          }
          .hero-copy {
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            gap: 1.25mm;
            flex: 1 1 auto;
            min-width: 0;
            padding-top: 0;
          }
          .hero-title {
            margin: 0;
            font-size: 32px;
            font-weight: 800;
            letter-spacing: 0;
            color: #1f1710;
            line-height: 1.12;
          }
          .doc-chip {
            display: inline-flex;
            align-items: center;
            border-radius: 999px;
            background: rgba(var(--accent-rgb), 0.12);
            color: var(--accent);
            font-size: 14px;
            font-weight: 800;
            padding: 1mm 4.3mm;
            position: relative;
          }
          .doc-chip::after {
            content: "";
            position: absolute;
            top: 58%;
            right: calc(100% + 4mm);
            width: 42mm;
            border-top: 1px solid rgba(var(--accent-rgb), 0.38);
          }
          .party-line {
            display: flex;
            flex-wrap: wrap;
            gap: 1mm;
            align-items: baseline;
            color: rgba(47, 36, 24, 0.9);
            font-size: 14.4px;
            line-height: 1.5;
            padding-bottom: 0;
            margin-bottom: -5mm;
            transform: translate(-92px, 2mm);
          }
          .party-label {
            color: rgba(58, 40, 19, 0.72);
            font-weight: 600;
          }
          .party-value {
            font-weight: 800;
          }
          .brand-panel {
            display: flex;
            align-items: center;
            justify-content: flex-start;
            direction: ltr;
            min-height: 34mm;
            min-width: 92mm;
            flex: 0 0 92mm;
            margin-top: 0;
            align-self: flex-start;
            transform: translateY(6.5mm);
          }
          .brand-mark {
            width: 92mm;
            height: 34mm;
            flex: 0 0 92mm;
            display: flex;
            align-items: center;
            justify-content: flex-start;
            border-radius: 0;
            background: transparent;
            overflow: hidden;
          }
          .logo {
            display: block;
            width: 100%;
            height: 100%;
            max-width: 92mm;
            max-height: 34mm;
            object-fit: cover;
            object-position: center 60%;
          }
          .logo-fallback {
            display: none;
            width: 100%;
            height: 100%;
            align-items: center;
            justify-content: center;
            border: 1px dashed rgba(var(--accent-rgb), 0.35);
            border-radius: 10px;
            color: var(--accent);
            text-align: center;
            padding: 2mm;
            font-weight: 700;
            font-size: 10px;
            line-height: 1.2;
          }
          .logo-fallback.visible {
            display: flex;
          }
          .info-grid {
            margin-top: 2.6mm;
            display: grid;
            gap: 3.4mm;
            grid-template-columns: 1fr 1fr;
          }
          .info-card {
            border: 1px solid rgba(var(--accent-rgb), 0.18);
            border-radius: 10px;
            background: rgba(255,255,255,0.62);
            padding: 2mm 3mm;
            box-shadow: inset 0 1px 0 rgba(255,255,255,0.7);
          }
          .info-row {
            display: grid;
            grid-template-columns: 8mm minmax(23mm, auto) 1fr;
            align-items: center;
            gap: 3mm;
            min-height: 8mm;
            padding: 1.1mm 0;
            border-bottom: 1px solid rgba(var(--accent-rgb), 0.1);
          }
          .info-row:last-child {
            border-bottom: 0;
            padding-bottom: 0;
          }
          .info-label {
            color: rgba(58, 40, 19, 0.72);
            font-size: 12px;
            font-weight: 650;
          }
          .info-value {
            text-align: left;
            font-size: 13.5px;
            font-weight: 700;
            color: #231911;
          }
          .info-icon {
            width: 7mm;
            height: 7mm;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            border: 1px solid rgba(var(--accent-rgb), 0.24);
            border-radius: 999px;
            color: var(--accent);
            background: rgba(var(--accent-rgb), 0.06);
            font-size: 12px;
            font-weight: 800;
          }
          .info-badge {
            display: inline-flex;
            align-items: center;
            border-radius: 999px;
            background: rgba(88, 156, 82, 0.16);
            color: #2d6f2b;
            font-size: 12px;
            font-weight: 800;
            padding: 1.2mm 3.5mm;
          }
          .items-card {
            margin-top: 3.4mm;
            overflow: hidden;
            border: 1px solid rgba(var(--accent-rgb), 0.16);
            border-radius: 8px;
            background: rgba(255,255,255,0.86);
          }
          table {
            width: 100%;
            margin-top: 0;
            border-collapse: collapse;
            table-layout: fixed;
          }
          thead th {
            text-align: right;
            background: linear-gradient(135deg, rgba(var(--accent-rgb), 1), rgba(var(--accent-rgb), 0.92));
            color: #fff;
            padding: 2.8mm 2mm;
            font-size: 12px;
            font-weight: 700;
            line-height: 1.15;
          }
          tbody td {
            padding: 1.95mm 2mm;
            border-top: 1px solid rgba(var(--accent-rgb), 0.12);
            font-size: 12px;
            line-height: 1.35;
            vertical-align: top;
          }
          .col-index { width: 7%; text-align: center; font-weight: 600; }
          .col-product {
            width: 48%;
            font-size: 13.2px;
            font-weight: 700;
            line-height: 1.45;
            white-space: normal;
            word-break: break-word;
          }
          .col-number { width: 12%; text-align: center; white-space: nowrap; font-weight: 700; }
          .col-text { width: 12%; }
          tbody tr:nth-child(even) td {
            background: rgba(250, 246, 239, 0.85);
          }
          .note-grid {
            margin-top: 3mm;
            display: grid;
            gap: 3mm;
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .note-card {
            border: 1px dashed rgba(var(--accent-rgb), 0.24);
            border-radius: 14px;
            background: rgba(255,255,255,0.72);
            padding: 3mm 3.5mm;
          }
          .note-title {
            color: rgba(58, 40, 19, 0.72);
            font-size: 11px;
            font-weight: 800;
          }
          .note-text {
            margin-top: 1.2mm;
            font-size: 11px;
            line-height: 1.4;
            font-weight: 600;
          }
          .bottom-grid {
            margin-top: auto;
            display: grid;
            gap: 3mm;
            grid-template-columns: 1.45fr 1.05fr;
            align-items: start;
            padding-top: 3mm;
          }
          .finance-column {
            display: grid;
            gap: 3mm;
          }
          .stat-cards {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 3mm;
          }
          .stat-card {
            border: 1px solid rgba(var(--accent-rgb), 0.16);
            border-radius: 8px;
            background: rgba(255,255,255,0.82);
            min-height: 21mm;
            padding: 3.5mm 2.8mm;
            text-align: center;
          }
          .stat-label {
            color: rgba(58, 40, 19, 0.72);
            font-size: 11px;
            font-weight: 700;
          }
          .stat-value {
            margin-top: 1.4mm;
            font-size: 14px;
            font-weight: 800;
          }
          .stat-paid .stat-value { color: #26723b; }
          .stat-outstanding .stat-value { color: #cc6f14; }
          .stat-extra .stat-value { color: var(--accent); }
          .signature-row {
            display: grid;
            gap: 3mm;
            grid-template-columns: 1fr 1fr;
          }
          .signature-box {
            min-height: 15mm;
            border: 1px solid rgba(var(--accent-rgb), 0.16);
            border-radius: 8px;
            background: rgba(255,255,255,0.82);
            padding: 3mm;
          }
          .signature-label {
            color: rgba(58, 40, 19, 0.76);
            font-size: 12px;
            font-weight: 800;
          }
          .signature-line {
            margin-top: 6mm;
            border-top: 1px dashed rgba(var(--accent-rgb), 0.4);
          }
          .summary-card {
            overflow: hidden;
            align-self: start;
            border: 1px solid rgba(var(--accent-rgb), 0.18);
            border-radius: 8px;
            background: rgba(255,255,255,0.86);
          }
          .summary-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 4mm;
            min-height: 8.6mm;
            padding: 1.8mm 4mm;
            border-bottom: 1px solid rgba(var(--accent-rgb), 0.1);
            font-size: 12px;
          }
          .summary-row:last-of-type {
            border-bottom: 0;
          }
          .summary-label {
            color: rgba(58, 40, 19, 0.76);
            font-weight: 700;
            line-height: 1.2;
            min-width: 0;
            white-space: normal;
          }
          .summary-value {
            font-weight: 800;
            direction: ltr;
            text-align: left;
            white-space: nowrap;
          }
          .summary-total {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 4mm;
            background: linear-gradient(135deg, rgba(var(--accent-rgb), 1), rgba(var(--accent-rgb), 0.88));
            color: #fff;
            padding: 4mm;
            text-align: center;
          }
          .summary-total-label {
            font-size: 18px;
            font-weight: 800;
            line-height: 1.15;
          }
          .summary-total-value {
            direction: ltr;
            font-size: 20px;
            font-weight: 800;
            line-height: 1.1;
            white-space: nowrap;
          }
          .footer-bar {
            margin-top: 3mm;
            padding: 2.5mm 0 0;
            display: grid;
            grid-template-columns: 1.45fr 1.05fr;
            gap: 3mm;
            border-top: 1px solid rgba(var(--accent-rgb), 0.16);
          }
          .footer-note {
            display: flex;
            flex-direction: column;
            gap: 1.5mm;
          }
          .footer-title {
            color: var(--accent);
            font-size: 12px;
            font-weight: 800;
          }
          .footer-copy {
            font-size: 16px;
            font-weight: 800;
            line-height: 1.35;
          }
          .footer-meta {
            color: rgba(58, 40, 19, 0.56);
            font-size: 11px;
            font-weight: 600;
          }
          .contact-card {
            display: grid;
            grid-template-columns: 1fr;
            gap: 4mm;
            direction: ltr;
            align-items: flex-start;
          }
          .contact-lines {
            display: flex;
            flex-direction: column;
            gap: 1.4mm;
            direction: rtl;
          }
          .contact-title {
            color: rgba(58, 40, 19, 0.72);
            font-size: 12px;
            font-weight: 800;
          }
          .contact-item {
            font-size: 11.5px;
            font-weight: 600;
            line-height: 1.3;
          }
          .qr-box {
            width: 18mm;
            height: 18mm;
            padding: 1.1mm;
            border: 1px solid rgba(var(--accent-rgb), 0.26);
            border-radius: 4px;
            background: #fff;
          }
          .qr-box svg {
            display: block;
            width: 100%;
            height: 100%;
          }
          #sheet.dense-lines {
            padding: 4.5mm 6mm 4mm;
          }
          #sheet.dense-lines table {
            margin-top: 0;
          }
          #sheet.dense-lines thead th {
            padding: 1.6mm 1.5mm;
            font-size: 9.5px;
          }
          #sheet.dense-lines tbody td {
            padding: 1mm 1.4mm;
            font-size: 10px;
            line-height: 1.08;
          }
          #sheet.dense-lines .col-product {
            font-size: 10.5px;
            line-height: 1.18;
          }
          #sheet.dense-lines .note-grid,
          #sheet.dense-lines .info-grid,
          #sheet.dense-lines .bottom-grid,
          #sheet.dense-lines .stat-cards,
          #sheet.dense-lines .signature-row,
          #sheet.dense-lines .footer-bar {
            gap: 3mm;
          }
          #sheet.dense-lines .note-grid {
            margin-top: 2mm;
          }
          #sheet.dense-lines .bottom-grid {
            margin-top: auto;
          }
          #sheet.dense-lines .note-card,
          #sheet.dense-lines .info-card,
          #sheet.dense-lines .stat-card,
          #sheet.dense-lines .signature-box {
            padding: 2.4mm 2.8mm;
          }
          #sheet.dense-lines .summary-row {
            min-height: 7.6mm;
            padding: 1.2mm 2.6mm;
            font-size: 11px;
          }
          #sheet.dense-lines .summary-total {
            padding: 2.4mm 3mm;
          }
          #sheet.dense-lines .summary-total-label {
            font-size: 12.5px;
          }
          #sheet.dense-lines .summary-total-value {
            font-size: 16px;
          }
          #sheet.dense-lines .footer-bar {
            margin-top: 1.8mm;
            padding-top: 2mm;
          }
          @media print {
            body {
              padding: 0;
              background: #fff;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            body.preview-mode { padding-top: 0; }
            .preview-toolbar { display: none; }
            #sheet {
              width: 210mm;
              min-height: 297mm;
              max-width: none;
              border: 0;
              box-shadow: none;
              border-radius: 0;
              padding: 5mm 7mm 4mm;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            #sheet::before {
              opacity: 0.62;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            #sheet.dense-lines {
              padding: 4.5mm 6mm 4mm;
            }
          }
        </style>
      </head>
      <body class="${isPreviewMode ? 'preview-mode' : 'print-mode'}">
        ${previewToolbar}
        <div id="sheet" class="${sheetDensityClass}">
          <div class="hero">
            <div class="hero-copy">
              <h1 class="hero-title">${escapeHtml(invoiceTitle)}</h1>
              <div class="party-line">
                <span class="party-label">${escapeHtml(partyLabel)}:</span>
                <span class="party-value">${escapeHtml(partyValue)}</span>
              </div>
              <div class="doc-chip">${escapeHtml(documentNo)}</div>
            </div>
            <div class="brand-panel">${logoBlock}</div>
          </div>

          <div class="info-grid">
            <div class="info-card">
              ${documentRowsHtml}
            </div>
            <div class="info-card">
              ${operationalRowsHtml}
            </div>
          </div>

          <div class="items-card">
            <table>
              <thead>
                <tr>${tableHeaders}</tr>
              </thead>
              <tbody>
                ${tableRows || `<tr><td colspan="${Math.max(lineColumns.length, 1)}">لا توجد بنود</td></tr>`}
              </tbody>
            </table>
          </div>

          ${notesPanelsHtml ? `<div class="note-grid">${notesPanelsHtml}</div>` : ''}

          <div class="bottom-grid">
            <div class="finance-column">
              <div class="stat-cards">
                <div class="stat-card stat-paid">
                  <div class="stat-label">المدفوع</div>
                  <div class="stat-value">${escapeHtml(settledAmount)}</div>
                </div>
                <div class="stat-card stat-outstanding">
                  <div class="stat-label">المتبقي</div>
                  <div class="stat-value">${escapeHtml(outstandingAmount)}</div>
                </div>
                <div class="stat-card stat-extra">
                  <div class="stat-label">${escapeHtml(auxiliaryStatLabel)}</div>
                  <div class="stat-value">${escapeHtml(auxiliaryStatValue)}</div>
                </div>
              </div>

              <div class="signature-row">
                <div class="signature-box">
                  <div class="signature-label">توقيع المستلم</div>
                  <div class="signature-line"></div>
                </div>
                <div class="signature-box">
                  <div class="signature-label">${escapeHtml(invoiceSignature)}</div>
                  <div class="signature-line"></div>
                </div>
              </div>
            </div>

            <div class="summary-card">
              ${summaryRowsHtml}
              <div class="summary-total">
                <span class="summary-total-label">الإجمالي</span>
                <span class="summary-total-value">${escapeHtml(totalAmount)}</span>
              </div>
            </div>
          </div>

          <div class="footer-bar">
            <div class="footer-note">
              <div class="footer-title">تذييل الفاتورة</div>
              <div class="footer-copy">${escapeMultiline(invoiceFooter)}</div>
              <div class="footer-meta">تم توليد هذه الفاتورة من النظام تلقائياً</div>
            </div>
            <div class="contact-card">
              <div class="contact-lines">
                <div class="contact-title">بيانات التواصل</div>
                ${contactRowsHtml}
              </div>
            </div>
          </div>
        </div>
        ${invoiceScript}
      </body>
    </html>
  `;
}

function getInvoiceLineColumns(resource: ResourceConfig, lines: Array<Record<string, unknown>>) {
  if (lines.length === 0) {
    return ['lineNo', 'productId', 'qty', 'unitPrice', 'lineTotal'];
  }

  const totalColumn = ['lineTotal', 'totalAmount', 'netAmount'].find((column) =>
    lines.some((line) => column in line),
  );
  const preferredOrder = ['lineNo', 'productId', 'qty', 'unitPrice'];
  if (lines.some((line) => getNumericValue(line.discountAmount) !== null && getNumericValue(line.discountAmount) !== 0)) {
    preferredOrder.push('discountAmount');
  }
  if (totalColumn) {
    preferredOrder.push(totalColumn);
  }

  const preferred = preferredOrder.filter((column) => column === 'lineNo' || lines.some((line) => column in line));
  if (preferred.length > 0) {
    return preferred;
  }

  return getLineColumns(resource, lines).filter(
    (column) =>
      ![
        'id',
        'purchaseInvoiceId',
        'salesInvoiceId',
        'salesReturnVoucherId',
        'createdAt',
        'updatedAt',
        'createdBy',
        'updatedBy',
        'deletedAt',
      ].includes(column),
  );
}

function getInvoiceColumnClass(column: string) {
  if (column === 'lineNo') {
    return 'col-index';
  }

  if (column === 'productId') {
    return 'col-product';
  }

  if (['qty', 'unitPrice', 'discountAmount', 'taxAmount', 'lineTotal', 'totalAmount', 'netAmount'].includes(column)) {
    return 'col-number';
  }

  return 'col-text';
}

function getLineCellDisplayValue({
  resource,
  line,
  lineIndex,
  column,
  referenceMaps,
  appSettings,
}: {
  resource: ResourceConfig;
  line: Record<string, unknown>;
  lineIndex: number;
  column: string;
  referenceMaps: Record<string, Record<string, string>>;
  appSettings: AppSettingsSummary;
}) {
  if (column === 'lineNo') {
    return String(line[column] ?? lineIndex + 1);
  }

  if (column === 'productId') {
    const productLabel = resolveInvoiceProductLabel(line, resource, referenceMaps, appSettings);
    if (hasDisplayValue(productLabel)) {
      return productLabel;
    }
  }

  return formatDisplayValue({
    resource,
    row: line,
    value: line[column],
    fieldKey: column,
    referenceMaps,
    appSettings,
  });
}

function resolveInvoiceProductLabel(
  line: Record<string, unknown>,
  resource: ResourceConfig,
  referenceMaps: Record<string, Record<string, string>>,
  appSettings: AppSettingsSummary,
) {
  const directKeys = [
    'productName',
    'productLabel',
    'materialName',
    'itemName',
    'displayName',
    'name',
    'nameAr',
    'description',
  ];

  for (const key of directKeys) {
    const value = getReadableInvoiceText(line[key]);
    if (value) {
      return value;
    }
  }

  const nestedKeys = ['product', 'productSnapshot', 'item', 'material'];
  for (const key of nestedKeys) {
    const value = line[key];
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const label = buildInvoiceRecordLabel(value as Record<string, unknown>);
      if (label) {
        return label;
      }
    }
  }

  return formatDisplayValue({
    resource,
    row: line,
    value: line.productId,
    fieldKey: 'productId',
    referenceMaps,
    appSettings,
  });
}

function buildInvoiceRecordLabel(record: Record<string, unknown>) {
  const keys = ['nameAr', 'name', 'title', 'displayName', 'code'];
  const parts = keys
    .map((key) => getReadableInvoiceText(record[key]))
    .filter((value): value is string => Boolean(value));

  return parts.length > 0 ? Array.from(new Set(parts)).slice(0, 2).join(' - ') : null;
}

function getReadableInvoiceText(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }

  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim();
  if (!normalized || normalized === '-') {
    return null;
  }

  if (/^[0-9a-f-]{24,}$/i.test(normalized)) {
    return null;
  }

  return normalized;
}

function formatInvoiceEnglishDate(value: unknown) {
  if (!value) {
    return null;
  }

  const parsed =
    value instanceof Date
      ? value
      : typeof value === 'number'
        ? new Date(value)
        : typeof value === 'string'
          ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value)
          : null;

  if (!parsed || Number.isNaN(parsed.getTime())) {
    return null;
  }

  const year = parsed.getUTCFullYear();
  const month = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  const day = String(parsed.getUTCDate()).padStart(2, '0');
  return `${year}/${month}/${day}`;
}

function getInvoiceStatusDisplayLabel(value: unknown, fallback: string) {
  const normalized = typeof value === 'string' ? value.trim().toUpperCase() : '';
  const statusMap: Record<string, string> = {
    ACTIVE: 'نشط',
    INACTIVE: 'غير نشط',
    LOCKED: 'مقفل',
    DRAFT: 'مسودة',
    SUBMITTED: 'بانتظار الاعتماد',
    APPROVED: 'معتمد',
    CANCELLED: 'ملغي',
    OPEN: 'مفتوح',
    IN_PROGRESS: 'قيد التنفيذ',
    CLOSED: 'مغلق',
    UNPAID: 'غير مدفوع',
    PARTIAL: 'جزئي',
    PAID: 'مدفوع',
  };

  if (normalized && statusMap[normalized]) {
    return statusMap[normalized];
  }

  return hasDisplayValue(fallback) ? fallback : '-';
}

function normalizePhoneDigits(value: string) {
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
  return value.replace(/[٠-٩۰-۹]/g, (digit) => {
    const arabicIndex = arabicDigits.indexOf(digit);
    if (arabicIndex >= 0) {
      return String(arabicIndex);
    }

    const persianIndex = persianDigits.indexOf(digit);
    return persianIndex >= 0 ? String(persianIndex) : digit;
  });
}

function buildQrCodeSvg(data: string) {
  const matrix = createQrCodeMatrix(data);
  if (!matrix) {
    return null;
  }

  const quietZone = 4;
  const viewSize = matrix.length + quietZone * 2;
  const path = matrix
    .flatMap((row, y) =>
      row.map((isDark, x) => (isDark ? `M${x + quietZone} ${y + quietZone}h1v1h-1z` : '')).filter(Boolean),
    )
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" role="img" aria-label="QR"><rect width="${viewSize}" height="${viewSize}" fill="#fff"/><path d="${path}" fill="#1d1712"/></svg>`;
}

function createQrCodeMatrix(data: string) {
  const version = 4;
  const size = 17 + version * 4;
  const dataCodewordCount = 80;
  const errorCorrectionCodewordCount = 20;
  const remainderBits = 7;
  const dataBytes = Array.from(new TextEncoder().encode(data));
  const maxByteLength = Math.floor((dataCodewordCount * 8 - 4 - 8) / 8);

  if (dataBytes.length > maxByteLength) {
    return null;
  }

  const bits: number[] = [];
  const appendBits = (value: number, length: number) => {
    for (let index = length - 1; index >= 0; index -= 1) {
      bits.push((value >>> index) & 1);
    }
  };

  appendBits(0x4, 4);
  appendBits(dataBytes.length, 8);
  for (const byte of dataBytes) {
    appendBits(byte, 8);
  }

  const capacityBits = dataCodewordCount * 8;
  appendBits(0, Math.min(4, capacityBits - bits.length));
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const dataCodewords: number[] = [];
  for (let index = 0; index < bits.length; index += 8) {
    dataCodewords.push(Number.parseInt(bits.slice(index, index + 8).join(''), 2));
  }

  for (let padIndex = 0; dataCodewords.length < dataCodewordCount; padIndex += 1) {
    dataCodewords.push(padIndex % 2 === 0 ? 0xec : 0x11);
  }

  const codewords = [
    ...dataCodewords,
    ...computeReedSolomonRemainder(dataCodewords, errorCorrectionCodewordCount),
  ];
  const dataModules = codewords.flatMap((codeword) =>
    Array.from({ length: 8 }, (_, index) => (codeword >>> (7 - index)) & 1),
  );
  dataModules.push(...Array(remainderBits).fill(0));

  const modules = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const reserved = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const setFunctionModule = (x: number, y: number, isDark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) {
      return;
    }
    modules[y][x] = isDark;
    reserved[y][x] = true;
  };

  drawQrFunctionPatterns(size, setFunctionModule);
  reserveQrFormatAreas(size, setFunctionModule);

  let bitIndex = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) {
      right = 5;
    }

    for (let vertical = 0; vertical < size; vertical += 1) {
      const y = upward ? size - 1 - vertical : vertical;
      for (let column = 0; column < 2; column += 1) {
        const x = right - column;
        if (!reserved[y][x]) {
          modules[y][x] = (dataModules[bitIndex] ?? 0) === 1;
          bitIndex += 1;
        }
      }
    }

    upward = !upward;
  }

  let bestMatrix: boolean[][] | null = null;
  let bestPenalty = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = modules.map((row) => [...row]);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (!reserved[y][x] && qrMaskApplies(mask, x, y)) {
          candidate[y][x] = !candidate[y][x];
        }
      }
    }
    drawQrFormatBits(candidate, mask);

    const penalty = getQrMaskPenalty(candidate);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMatrix = candidate;
    }
  }

  return bestMatrix;
}

function drawQrFunctionPatterns(
  size: number,
  setFunctionModule: (x: number, y: number, isDark: boolean) => void,
) {
  const drawFinder = (left: number, top: number) => {
    for (let y = -1; y <= 7; y += 1) {
      for (let x = -1; x <= 7; x += 1) {
        const isInside = x >= 0 && x <= 6 && y >= 0 && y <= 6;
        const isDark =
          isInside &&
          (x === 0 || x === 6 || y === 0 || y === 6 || (x >= 2 && x <= 4 && y >= 2 && y <= 4));
        setFunctionModule(left + x, top + y, isDark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(size - 7, 0);
  drawFinder(0, size - 7);

  for (let index = 8; index < size - 8; index += 1) {
    const isDark = index % 2 === 0;
    setFunctionModule(index, 6, isDark);
    setFunctionModule(6, index, isDark);
  }

  const alignmentCenter = size - 7;
  for (let y = -2; y <= 2; y += 1) {
    for (let x = -2; x <= 2; x += 1) {
      const distance = Math.max(Math.abs(x), Math.abs(y));
      setFunctionModule(alignmentCenter + x, alignmentCenter + y, distance !== 1);
    }
  }

  setFunctionModule(8, size - 8, true);
}

function reserveQrFormatAreas(
  size: number,
  setFunctionModule: (x: number, y: number, isDark: boolean) => void,
) {
  for (let index = 0; index <= 5; index += 1) {
    setFunctionModule(8, index, false);
  }
  setFunctionModule(8, 7, false);
  setFunctionModule(8, 8, false);
  setFunctionModule(7, 8, false);
  for (let index = 9; index < 15; index += 1) {
    setFunctionModule(14 - index, 8, false);
  }
  for (let index = 0; index < 8; index += 1) {
    setFunctionModule(size - 1 - index, 8, false);
  }
  for (let index = 8; index < 15; index += 1) {
    setFunctionModule(8, size - 15 + index, false);
  }
  setFunctionModule(8, size - 8, true);
}

function drawQrFormatBits(matrix: boolean[][], mask: number) {
  const size = matrix.length;
  const bits = getQrFormatBits(mask);
  const set = (x: number, y: number, index: number) => {
    matrix[y][x] = ((bits >>> index) & 1) !== 0;
  };

  for (let index = 0; index <= 5; index += 1) {
    set(8, index, index);
  }
  set(8, 7, 6);
  set(8, 8, 7);
  set(7, 8, 8);
  for (let index = 9; index < 15; index += 1) {
    set(14 - index, 8, index);
  }
  for (let index = 0; index < 8; index += 1) {
    set(size - 1 - index, 8, index);
  }
  for (let index = 8; index < 15; index += 1) {
    set(8, size - 15 + index, index);
  }
  matrix[size - 8][8] = true;
}

function getQrFormatBits(mask: number) {
  const errorCorrectionLevelBits = 1;
  const data = (errorCorrectionLevelBits << 3) | mask;
  let remainder = data << 10;
  const generator = 0x537;

  for (let bit = 14; bit >= 10; bit -= 1) {
    if (((remainder >>> bit) & 1) !== 0) {
      remainder ^= generator << (bit - 10);
    }
  }

  return ((data << 10) | (remainder & 0x3ff)) ^ 0x5412;
}

function qrMaskApplies(mask: number, x: number, y: number) {
  switch (mask) {
    case 0:
      return (x + y) % 2 === 0;
    case 1:
      return y % 2 === 0;
    case 2:
      return x % 3 === 0;
    case 3:
      return (x + y) % 3 === 0;
    case 4:
      return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5:
      return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6:
      return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default:
      return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

function getQrMaskPenalty(matrix: boolean[][]) {
  const size = matrix.length;
  let penalty = 0;

  for (let y = 0; y < size; y += 1) {
    penalty += getQrLinePenalty(matrix[y]);
  }
  for (let x = 0; x < size; x += 1) {
    penalty += getQrLinePenalty(matrix.map((row) => row[x]));
  }

  for (let y = 0; y < size - 1; y += 1) {
    for (let x = 0; x < size - 1; x += 1) {
      const color = matrix[y][x];
      if (matrix[y][x + 1] === color && matrix[y + 1][x] === color && matrix[y + 1][x + 1] === color) {
        penalty += 3;
      }
    }
  }

  const finderPattern = [true, false, true, true, true, false, true];
  const lightRun = [false, false, false, false];
  for (let y = 0; y < size; y += 1) {
    penalty += getQrFinderPenalty(matrix[y], finderPattern, lightRun);
  }
  for (let x = 0; x < size; x += 1) {
    penalty += getQrFinderPenalty(matrix.map((row) => row[x]), finderPattern, lightRun);
  }

  const darkModules = matrix.flat().filter(Boolean).length;
  penalty += Math.floor(Math.abs(darkModules * 20 - size * size * 10) / (size * size)) * 10;
  return penalty;
}

function getQrLinePenalty(line: boolean[]) {
  let penalty = 0;
  let runColor = line[0];
  let runLength = 1;

  for (let index = 1; index <= line.length; index += 1) {
    if (index < line.length && line[index] === runColor) {
      runLength += 1;
    } else {
      if (runLength >= 5) {
        penalty += 3 + (runLength - 5);
      }
      runColor = line[index];
      runLength = 1;
    }
  }

  return penalty;
}

function getQrFinderPenalty(line: boolean[], finderPattern: boolean[], lightRun: boolean[]) {
  let penalty = 0;
  const matches = (start: number, pattern: boolean[]) =>
    pattern.every((value, offset) => line[start + offset] === value);

  for (let index = 0; index <= line.length - 11; index += 1) {
    if (
      matches(index, finderPattern) &&
      (matches(index + 7, lightRun) || (index >= 4 && matches(index - 4, lightRun)))
    ) {
      penalty += 40;
    }
  }

  return penalty;
}

function computeReedSolomonRemainder(data: number[], degree: number) {
  const { exp, log } = buildGaloisTables();
  const multiply = (left: number, right: number) =>
    left === 0 || right === 0 ? 0 : exp[log[left] + log[right]];
  let generator = [1];

  for (let degreeIndex = 0; degreeIndex < degree; degreeIndex += 1) {
    const next = Array(generator.length + 1).fill(0);
    for (let index = 0; index < generator.length; index += 1) {
      next[index] ^= multiply(generator[index], 1);
      next[index + 1] ^= multiply(generator[index], exp[degreeIndex]);
    }
    generator = next;
  }

  const message = [...data, ...Array(degree).fill(0)];
  for (let index = 0; index < data.length; index += 1) {
    const factor = message[index];
    if (factor === 0) {
      continue;
    }
    for (let generatorIndex = 0; generatorIndex < generator.length; generatorIndex += 1) {
      message[index + generatorIndex] ^= multiply(generator[generatorIndex], factor);
    }
  }

  return message.slice(data.length);
}

function buildGaloisTables() {
  const exp = Array<number>(512).fill(0);
  const log = Array<number>(256).fill(0);
  let value = 1;

  for (let index = 0; index < 255; index += 1) {
    exp[index] = value;
    log[value] = index;
    value <<= 1;
    if (value & 0x100) {
      value ^= 0x11d;
    }
  }

  for (let index = 255; index < exp.length; index += 1) {
    exp[index] = exp[index - 255];
  }

  return { exp, log };
}

function getInvoiceInfoIcon(label: string) {
  if (/رقم|مستند|فاتورة/.test(label)) {
    return '▤';
  }

  if (/Date|تاريخ/.test(label)) {
    return '◷';
  }

  if (/حالة/.test(label)) {
    return '✓';
  }

  if (/سداد|دفع/.test(label)) {
    return '$';
  }

  if (/مستودع|مسار|سيارة|حافظة/.test(label)) {
    return '⌂';
  }

  return '•';
}

function pickFirstDisplayValue(...values: Array<string | null | undefined>) {
  for (const value of values) {
    if (typeof value === 'string' && hasDisplayValue(value)) {
      return value;
    }
  }

  return '-';
}

function resolveInvoiceLogoUrl(path?: string | null) {
  const normalized = path?.trim();
  if (!normalized) {
    return null;
  }

  if (/^(https?:|data:image\/)/i.test(normalized)) {
    return normalized;
  }

  if (normalized.startsWith('/brand/') && typeof window !== 'undefined') {
    return `${window.location.origin}${normalized}`;
  }

  return resolveAssetUrl(normalized);
}

function normalizeInvoiceHexColor(color?: string | null) {
  const candidate = color?.trim() || '#8B5E34';
  return /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(candidate) ? candidate.toUpperCase() : '#8B5E34';
}

function hexToRgb(color: string) {
  const clean = color.replace('#', '');
  const expanded = clean.length === 3 ? clean.split('').map((part) => `${part}${part}`).join('') : clean;
  const parsed = Number.parseInt(expanded, 16);
  if (!Number.isFinite(parsed)) {
    return { red: 139, green: 94, blue: 52 };
  }

  return {
    red: (parsed >> 16) & 255,
    green: (parsed >> 8) & 255,
    blue: parsed & 255,
  };
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeMultiline(value: string) {
  return escapeHtml(value).replace(/\n/g, '<br/>');
}

function hasDisplayValue(value: string) {
  const normalized = value.trim();
  return Boolean(normalized && normalized !== '-' && normalized !== '—');
}

function normalizeStatus(value: unknown): StatusValue {
  if (value === 'true' || value === true) return 'ACTIVE';
  if (value === 'false' || value === false) return 'INACTIVE';
  return (value as StatusValue) ?? 'DRAFT';
}

function getHeaderRecord(record: Record<string, unknown> | null) {
  if (!record) return null;

  if ('header' in record && typeof record.header === 'object' && record.header !== null) {
    return record.header as Record<string, unknown>;
  }

  return record;
}

function getSectionColumns(row: Record<string, unknown>) {
  return Object.keys(row).filter((key) => key !== 'detailUrl');
}

function getLineColumns(resource: ResourceConfig, lines: Array<Record<string, unknown>>) {
  if (lines.length === 0) {
    return [];
  }

  if (resource.key === 'opening-balance-documents') {
    return [
      'lineNo',
      'targetType',
      'productId',
      'storageLocationId',
      'customerId',
      'supplierId',
      'cashHolderId',
      'vehicleId',
      'custodyDimension',
      'signedQty',
      'signedAmount',
      'notes',
    ].filter((key) => lines.some((line) => key in line));
  }

  const configuredColumns =
    resource.lineFields
      ?.map((field) => field.name)
      .filter((key) => !hiddenLineKeys.has(key) && lines.some((line) => key in line)) ?? [];

  if (configuredColumns.length > 0) {
    if (isInvoiceResource(resource)) {
      const invoiceColumns = [
        'lineNo',
        ...configuredColumns,
        'discountAmount',
        'taxAmount',
        'lineTotal',
        'totalAmount',
        'netAmount',
      ];

      return Array.from(new Set(invoiceColumns)).filter((key) => lines.some((line) => key in line));
    }

    return configuredColumns;
  }

  return Object.keys(lines[0]).filter((key) => !hiddenLineKeys.has(key));
}

function isCompactPartyDetails(resource: ResourceConfig) {
  return resource.key === 'suppliers' || resource.key === 'customers';
}

function isInvoiceResource(resource: ResourceConfig) {
  return resource.key === 'purchase-invoices' || resource.key === 'sales-invoices';
}

function buildPartySummary(
  resourceKey: string,
  headerRecord: Record<string, unknown> | null,
  relatedSections: RelatedSection[],
): PartySummary | null {
  if (!headerRecord) {
    return null;
  }

  const outstandingAmount = getNumericValue(headerRecord.outstandingAmount) ?? 0;

  if (resourceKey === 'customers') {
    const salesInvoices = findSectionByRoutePrefix(relatedSections, ['/transactions/sales-invoices/']);
    const receiptVouchers = findSectionByRoutePrefix(relatedSections, ['/transactions/receipt-vouchers/']);
    const salesReturns = findSectionByRoutePrefix(relatedSections, ['/transactions/sales-return-vouchers/']);

    return {
      title: 'ملخص حركة العميل',
      metrics: [
        {
          key: 'outstanding',
          label: 'الرصيد الحالي',
          amount: outstandingAmount,
          fieldKey: 'outstandingAmount',
          count: 1,
          countLabel: 'سجل رصيد',
        },
        {
          key: 'sales',
          label: 'إجمالي المبيعات',
          amount: sumSectionAmounts(salesInvoices),
          fieldKey: 'totalAmount',
          count: salesInvoices?.rows.length ?? 0,
          countLabel: 'عدد الفواتير',
        },
        {
          key: 'receipts',
          label: 'إجمالي المقبوضات',
          amount: sumSectionAmounts(receiptVouchers),
          fieldKey: 'totalAmount',
          count: receiptVouchers?.rows.length ?? 0,
          countLabel: 'عدد السندات',
        },
        {
          key: 'returns',
          label: 'إجمالي المرتجعات',
          amount: sumSectionAmounts(salesReturns),
          fieldKey: 'totalAmount',
          count: salesReturns?.rows.length ?? 0,
          countLabel: 'عدد المرتجعات',
        },
      ],
    };
  }

  if (resourceKey === 'suppliers') {
    const purchaseInvoices = findSectionByRoutePrefix(relatedSections, ['/transactions/purchase-invoices/']);
    const paymentVouchers = findSectionByRoutePrefix(relatedSections, ['/transactions/supplier-payment-vouchers/']);

    return {
      title: 'ملخص حركة المورد',
      metrics: [
        {
          key: 'outstanding',
          label: 'الرصيد الحالي',
          amount: outstandingAmount,
          fieldKey: 'outstandingAmount',
          count: 1,
          countLabel: 'سجل رصيد',
        },
        {
          key: 'purchases',
          label: 'إجمالي المشتريات',
          amount: sumSectionAmounts(purchaseInvoices),
          fieldKey: 'totalAmount',
          count: purchaseInvoices?.rows.length ?? 0,
          countLabel: 'عدد الفواتير',
        },
        {
          key: 'payments',
          label: 'إجمالي الدفعات',
          amount: sumSectionAmounts(paymentVouchers),
          fieldKey: 'totalAmount',
          count: paymentVouchers?.rows.length ?? 0,
          countLabel: 'عدد السندات',
        },
      ],
    };
  }

  return null;
}

function findSectionByRoutePrefix(relatedSections: RelatedSection[], routePrefixes: string[]) {
  return (
    relatedSections.find((section) =>
      section.rows.some((row) => {
        const detailUrl = typeof row.detailUrl === 'string' ? row.detailUrl : '';
        return routePrefixes.some((prefix) => detailUrl.includes(prefix));
      }),
    ) ?? null
  );
}

function sumSectionAmounts(section: RelatedSection | null) {
  if (!section) {
    return 0;
  }

  return section.rows.reduce((sum, row) => {
    const amount =
      getNumericValue(row.totalAmount) ??
      getNumericValue(row.allocatedAmount) ??
      getNumericValue(row.settledAmount) ??
      getNumericValue(row.outstandingAmount) ??
      getNumericValue(row.creditAmount) ??
      0;

    return sum + amount;
  }, 0);
}

function getSectionListPath(title: string) {
  if (title.includes('فواتير الشراء')) return '/transactions/purchase-invoices';
  if (title.includes('سندات دفع المورد')) return '/transactions/supplier-payment-vouchers';
  if (title.includes('فواتير المبيعات')) return '/transactions/sales-invoices';
  if (title.includes('سندات القبض')) return '/transactions/receipt-vouchers';
  if (title.includes('مرتجعات المبيعات')) return '/transactions/sales-return-vouchers';
  return null;
}

function getSectionTargetHref(
  title: string,
  resourceKey: string,
  ownerId: string,
  fallbackDetailUrl: unknown,
) {
  const basePath = getSectionListPath(title);
  if (!basePath) {
    return typeof fallbackDetailUrl === 'string' ? String(fallbackDetailUrl) : '#';
  }

  const params = new URLSearchParams();

  if (resourceKey === 'suppliers') {
    if (title.includes('فواتير الشراء') || title.includes('سندات دفع المورد')) {
      params.set('supplierId', ownerId);
    }
  }

  if (resourceKey === 'customers') {
    if (
      title.includes('فواتير المبيعات') ||
      title.includes('سندات القبض') ||
      title.includes('مرتجعات المبيعات')
    ) {
      params.set('customerId', ownerId);
    }
  }

  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

function formatSectionTotal(
  rows: Array<Record<string, unknown>>,
  appSettings: Parameters<typeof formatMaybeMoney>[2],
) {
  const total = rows.reduce((sum, row) => {
    const value =
      getNumericValue(row.totalAmount) ??
      getNumericValue(row.outstandingAmount) ??
      getNumericValue(row.allocatedAmount) ??
      0;

    return sum + value;
  }, 0);

  return formatMaybeMoney(total, 'totalAmount', appSettings);
}

function getSectionIcon(title: string) {
  if (title.includes('فواتير الشراء') || title.includes('فواتير المبيعات')) {
    return <FileText className="h-7 w-7" />;
  }

  if (title.includes('سندات دفع المورد') || title.includes('سندات القبض')) {
    return <HandCoins className="h-7 w-7" />;
  }

  if (title.includes('مرتجعات المبيعات')) {
    return <RotateCcw className="h-7 w-7" />;
  }

  return <ReceiptText className="h-7 w-7" />;
}

function getNumericValue(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string' && value.trim()) {
    const normalized = value.replace(/,/g, '');
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

const hiddenLineKeys = new Set([
  'id',
  'headerId',
  'documentId',
  'sourceSalesInvoiceLineId',
  'createdAt',
  'updatedAt',
  'deletedAt',
  'detailUrl',
]);

function getRelatedFieldLabel(key: string) {
  const labels: Record<string, string> = {
    previewLabel: 'المرفق',
    fileName: 'الملف',
    mimeType: 'نوع الملف',
    fileSizeBytes: 'الحجم',
    uploadedAt: 'تاريخ الرفع',
    uploadedBy: 'رفع بواسطة',
    documentType: 'نوع المستند',
    documentId: 'معرف المستند',
    actionType: 'الإجراء',
    fromStatus: 'من حالة',
    toStatus: 'إلى حالة',
    actionBy: 'نفذ بواسطة',
    actionAt: 'تاريخ الإجراء',
    remarks: 'الملاحظات',
    recipientPhone: 'رقم الهاتف',
    createdAtLabel: 'وقت المحاولة',
    providerMessageId: 'معرف الرسالة',
    errorMessage: 'سبب الفشل',
    previousOutstandingAmount: 'الرصيد السابق',
    invoiceOutstandingAmount: 'مستحق هذه الفاتورة',
    totalOutstandingAfter: 'الإجمالي بعد الفاتورة',
    documentNo: 'رقم المستند',
    documentDate: 'التاريخ',
    status: 'الحالة',
    paymentStatus: 'حالة السداد',
    totalAmount: 'الإجمالي',
    settledAmount: 'المسدد',
    outstandingAmount: 'المستحق',
    allocatedAmount: 'المخصص',
    unallocatedAmount: 'غير المخصص',
    cashAmount: 'النقدي',
    creditAmount: 'الآجل',
    cashRefundAmount: 'المرتجع النقدي',
  };

  return labels[key] ?? key;
}

function getSectionDescription(title: string) {
  if (title.includes('سندات')) {
    return 'اضغط لفتح صفحة مستقلة تعرض المستندات المرتبطة بشكل أوضح.';
  }

  if (title.includes('فواتير')) {
    return 'اضغط لفتح صفحة مستقلة تعرض الفواتير المرتبطة بشكل أوضح.';
  }

  return 'اضغط لفتح صفحة مستقلة تعرض التفاصيل المرتبطة بشكل أوضح.';
}

function getApiErrorMessage(error: unknown, fallback: string) {
  if (!(error instanceof Error) || !error.message) {
    return fallback;
  }

  try {
    const parsed = JSON.parse(error.message) as {
      message?: string;
      error?: string | { message?: string | string[] };
    };
    const nestedError = typeof parsed.error === 'object' && parsed.error !== null ? parsed.error : null;

    if (typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error;
    }

    if (Array.isArray(nestedError?.message) && nestedError.message.length > 0) {
      return nestedError.message.join(' | ');
    }

    if (typeof nestedError?.message === 'string' && nestedError.message.trim()) {
      return nestedError.message;
    }

    if (typeof parsed.message === 'string' && parsed.message.trim()) {
      return parsed.message;
    }
  } catch {
    return error.message;
  }

  return fallback;
}

function resolveDetailsErrorTitle(error: unknown) {
  return isPermissionError(error) ? 'غير مسموح لك بعرض هذا السجل' : 'تعذر جلب التفاصيل';
}

function shouldUseMockFallback(error: unknown) {
  return isBackendUnreachableError(error);
}

function isPermissionError(error: unknown) {
  if (!(error instanceof Error)) {
    return false;
  }

  return /forbidden|غير مصرح|غير مسموح|unauthorized|401|403/i.test(error.message);
}

function isBackendUnreachableError(error: unknown) {
  if (!(error instanceof Error)) {
    return false;
  }

  return /failed to fetch|load failed|networkerror|network error|aborterror|تعذر الاتصال|backend/i.test(
    error.message,
  );
}
