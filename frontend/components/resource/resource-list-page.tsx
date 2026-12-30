'use client';

import Link from 'next/link';
import { KeyboardEvent, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PageToolbar } from '@/components/ui/page-toolbar';
import { Select } from '@/components/ui/select';
import { StateBlock } from '@/components/ui/state-block';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { apiDelete, apiGet, apiPost } from '@/lib/api';
import { useAppSettings } from '@/lib/app-settings';
import { formatDisplayValue } from '@/lib/display-value';
import { exportRowsToCsv } from '@/lib/export';
import { buildMockList } from '@/lib/mock-data';
import { canAccess, loadPermissionMap } from '@/lib/permissions';
import { loadReferenceLabelMaps } from '@/lib/reference-display';
import { PaginatedResponse, ResourceConfig, StatusValue } from '@/lib/types';

type ResourceListPageProps = {
  resource: ResourceConfig;
};

type PageErrorState = {
  title: string;
  description: string;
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

export function ResourceListPage({ resource }: ResourceListPageProps) {
  const searchParams = useSearchParams();
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<PageErrorState | null>(null);
  const [rows, setRows] = useState<PaginatedResponse<Record<string, unknown>> | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [referenceMaps, setReferenceMaps] = useState<Record<string, Record<string, string>>>({});
  const [productCategoryId, setProductCategoryId] = useState('');
  const [productOrigin, setProductOrigin] = useState('');
  const [materialFiltersLoading, setMaterialFiltersLoading] = useState(false);
  const [materialFilterOptions, setMaterialFilterOptions] = useState<{
    categories: Array<{ id: string; label: string }>;
    origins: string[];
  }>({
    categories: [],
    origins: [],
  });
  const permissionMap = useMemo(() => loadPermissionMap(), []);
  const permissionPrefix = resource.permissionPrefix ?? resource.key;
  const appSettings = useAppSettings();
  const isProductsResource = resource.key === 'products';
  const supportsInvoicePrinting = resource.key === 'purchase-invoices' || resource.key === 'sales-invoices';
  const supportsPartySummary = resource.key === 'suppliers' || resource.key === 'customers';

  function applySearch() {
    setPage(1);
    setQuery(searchInput.trim());
  }

  function resetSearch() {
    setPage(1);
    setSearchInput('');
    setQuery('');
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') {
      return;
    }

    event.preventDefault();
    applySearch();
  }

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
    if (!isProductsResource) {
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
  }, [isProductsResource]);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        setLoading(true);
        setError(null);

        const params = new URLSearchParams({
          page: String(page),
          pageSize: '10',
        });

        if (query.trim()) params.set('search', query.trim());
        if (status) params.set('status', status);
        if (isProductsResource && productCategoryId) params.set('productCategoryId', productCategoryId);
        if (isProductsResource && productOrigin) params.set('origin', productOrigin);
        searchParams.forEach((value, key) => {
          if (!['page', 'pageSize', 'search', 'status', 'productCategoryId', 'origin'].includes(key) && value) {
            params.set(key, value);
          }
        });

        const response = await apiGet<PaginatedResponse<Record<string, unknown>>>(
          `${resource.apiPath}?${params.toString()}`,
        );

        if (active) {
          setRows(response);
        }
      } catch (caught) {
        if (active) {
          setRows(shouldUseMockFallback(caught) ? buildMockList(resource) : null);
          setError({
            title: resolveListErrorTitle(caught),
            description: getApiErrorMessage(caught, 'تعذر جلب البيانات من الخادم.'),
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
  }, [isProductsResource, page, productCategoryId, productOrigin, query, resource, searchParams, status]);

  const data = rows?.data ?? [];
  const meta = rows?.meta;

  const statusOptions = useMemo(() => {
    if (!resource.supportsStatus) return [];

    return resource.type === 'master'
      ? [
          { value: 'ACTIVE', label: 'نشط' },
          { value: 'INACTIVE', label: 'غير نشط' },
        ]
      : [
          { value: 'DRAFT', label: 'مسودة' },
          { value: 'SUBMITTED', label: 'بانتظار الاعتماد' },
          { value: 'APPROVED', label: 'معتمد' },
          { value: 'CANCELLED', label: 'ملغي' },
        ];
  }, [resource.supportsStatus, resource.type]);

  async function handleDocumentAction(id: string, action: 'approve' | 'cancel') {
    const confirmed =
      typeof window === 'undefined'
        ? true
        : window.confirm(action === 'approve' ? 'تأكيد اعتماد المستند؟' : 'تأكيد إلغاء المستند؟');

    if (!confirmed) {
      return;
    }

    try {
      setError(null);
      setActionLoadingId(id);
      await apiPost(`${resource.apiPath}/${id}/${action}`, {});
      setRows((current) => {
        if (!current) return current;

        return {
          ...current,
          data: current.data.map((item) =>
            item.id === id ? { ...item, status: action === 'approve' ? 'APPROVED' : 'CANCELLED' } : item,
          ),
        };
      });
    } catch (caught) {
      setError({
        title: action === 'approve' ? 'تعذر اعتماد المستند' : 'تعذر إلغاء المستند',
        description: getApiErrorMessage(caught, 'تعذر تنفيذ العملية على الخادم.'),
      });
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleDelete(id: string) {
    const confirmed =
      typeof window === 'undefined'
        ? true
        : window.confirm('تأكيد حذف السجل؟ قد لا يمكن التراجع عن هذه العملية بسهولة.');

    if (!confirmed) {
      return;
    }

    try {
      setError(null);
      setActionLoadingId(id);
      await apiDelete(`${resource.apiPath}/${id}`);
      setRows((current) => {
        if (!current) return current;

        const nextData = current.data.filter((item) => String(item.id) !== id);

        return {
          ...current,
          data: nextData,
          meta: current.meta
            ? {
                ...current.meta,
                total: Math.max(0, current.meta.total - 1),
              }
            : current.meta,
        };
      });
    } catch (caught) {
      setError({
        title: 'تعذر حذف السجل',
        description: getApiErrorMessage(caught, 'تعذر حذف السجل من الخادم.'),
      });
    } finally {
      setActionLoadingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>إدارة {resource.label}</CardTitle>
          <CardDescription>قائمة موحدة مع بحث وفلاتر وترقيم صفحات وإجراءات سريعة.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <PageToolbar>
            <div
              className={
                isProductsResource
                  ? 'grid flex-1 gap-3 lg:grid-cols-[minmax(0,1.2fr)_240px_220px_220px]'
                  : 'grid flex-1 gap-3 lg:grid-cols-[minmax(0,1.35fr)_240px]'
              }
            >
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder={resource.searchPlaceholder}
              />

              {resource.supportsStatus ? (
                <Select
                  value={status}
                  onChange={(event) => {
                    setPage(1);
                    setStatus(event.target.value);
                  }}
                >
                  <option value="">كل الحالات</option>
                  {statusOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              ) : null}

              {isProductsResource ? (
                <Select
                  value={productCategoryId}
                  onChange={(event) => {
                    setPage(1);
                    setProductCategoryId(event.target.value);
                  }}
                  disabled={materialFiltersLoading}
                >
                  <option value="">{materialFiltersLoading ? 'جار تحميل الأصناف...' : 'كل الأصناف'}</option>
                  {materialFilterOptions.categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.label}
                    </option>
                  ))}
                </Select>
              ) : null}

              {isProductsResource ? (
                <Select
                  value={productOrigin}
                  onChange={(event) => {
                    setPage(1);
                    setProductOrigin(event.target.value);
                  }}
                  disabled={materialFiltersLoading}
                >
                  <option value="">{materialFiltersLoading ? 'جار تحميل المناشئ...' : 'كل المناشئ'}</option>
                  {materialFilterOptions.origins.map((origin) => (
                    <option key={origin} value={origin}>
                      {origin}
                    </option>
                  ))}
                </Select>
              ) : null}
            </div>

            <div className="flex w-full flex-wrap justify-end gap-2 lg:w-auto">
              <Button variant="outline" onClick={applySearch}>
                بحث
              </Button>
              <Button variant="outline" onClick={resetSearch}>
                مسح البحث
              </Button>
              {isProductsResource ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setPage(1);
                    setProductCategoryId('');
                    setProductOrigin('');
                    setSearchInput('');
                    setQuery('');
                  }}
                >
                  مسح الكل
                </Button>
              ) : null}
              {resource.exportable !== false && canAccess(permissionMap, permissionPrefix, 'export') ? (
                <Button variant="outline" onClick={() => exportRowsToCsv(resource.key, data)}>
                  تصدير CSV
                </Button>
              ) : null}

              {supportsInvoicePrinting ? (
                <Button variant="outline" onClick={() => window.print()}>
                  طباعة
                </Button>
              ) : null}

              {resource.importPath && canAccess(permissionMap, permissionPrefix, 'create') ? (
                <Link href={resource.importPath}>
                  <Button variant="outline">{resource.importLabel ?? 'استيراد'}</Button>
                </Link>
              ) : null}

              {resource.key === 'products' && canAccess(permissionMap, permissionPrefix, 'create') ? (
                <Link href="/master/products/manager">
                  <Button variant="outline">إدارة متقدمة</Button>
                </Link>
              ) : null}

              {canAccess(permissionMap, permissionPrefix, 'create') ? (
                <Link href={`${resource.path}/new`}>
                  <Button className="w-full">إضافة {resource.singularLabel}</Button>
                </Link>
              ) : null}
            </div>
          </PageToolbar>

          {error ? <StateBlock title={error.title} description={error.description} tone="warning" /> : null}

          <TableWrapper className="bg-panel/95">
            <Table className="min-w-[920px]">
              <THead>
                <TR>
                  {resource.columns.map((column) => (
                    <TH key={column.key}>{column.label}</TH>
                  ))}
                  <TH>الإجراءات</TH>
                </TR>
              </THead>
              <TBody>
                {loading ? (
                  <TR>
                    <TD colSpan={resource.columns.length + 1}>
                      <div className="py-6 text-center text-sm text-muted">جار تحميل البيانات...</div>
                    </TD>
                  </TR>
                ) : data.length === 0 ? (
                  <TR>
                    <TD colSpan={resource.columns.length + 1}>
                      <div className="py-6 text-center text-sm text-muted">لا توجد بيانات متاحة.</div>
                    </TD>
                  </TR>
                ) : (
                  data.map((row) => (
                    <TR key={String(row.id)}>
                      {resource.columns.map((column) => (
                        <TD key={column.key}>
                          {column.isStatus ? (
                            <StatusBadge value={normalizeStatus(row[column.key])} />
                          ) : (
                            formatDisplayValue({
                              resource,
                              row,
                              value: row[column.key],
                              fieldKey: column.key,
                              referenceMaps,
                              appSettings,
                            })
                          )}
                        </TD>
                      ))}

                      <TD>
                        <div className="flex flex-wrap gap-2">
                          <Link href={`${resource.path}/${row.id}`}>
                            <Button size="sm" variant="outline">
                              عرض
                            </Button>
                          </Link>

                          {supportsPartySummary ? (
                            <Link href={`${resource.path}/${row.id}#party-summary`}>
                              <Button size="sm" variant="secondary">
                                ملخص
                              </Button>
                            </Link>
                          ) : null}

                          {resource.type === 'master' ? (
                            <Link href={`${resource.path}/${row.id}/edit`}>
                              <Button size="sm" variant="secondary">
                                تعديل
                              </Button>
                            </Link>
                          ) : null}

                          {resource.actions?.includes('approve') &&
                          canAccess(permissionMap, permissionPrefix, 'approve') &&
                          canRunAction(row.status, 'approve') ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              loading={actionLoadingId === row.id}
                              onClick={() => handleDocumentAction(String(row.id), 'approve')}
                            >
                              اعتماد
                            </Button>
                          ) : null}

                          {resource.actions?.includes('cancel') &&
                          canAccess(permissionMap, permissionPrefix, 'cancel') &&
                          canRunAction(row.status, 'cancel') ? (
                            <Button
                              size="sm"
                              variant="danger"
                              loading={actionLoadingId === row.id}
                              onClick={() => handleDocumentAction(String(row.id), 'cancel')}
                            >
                              إلغاء
                            </Button>
                          ) : null}

                          {resource.type === 'master' ? (
                            <Button
                              size="sm"
                              variant="danger"
                              loading={actionLoadingId === row.id}
                              onClick={() => handleDelete(String(row.id))}
                            >
                              حذف
                            </Button>
                          ) : null}
                        </div>
                      </TD>
                    </TR>
                  ))
                )}
              </TBody>
            </Table>
          </TableWrapper>

          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-accent-soft/20 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <div>
              الصفحة {meta?.page ?? 1} من {meta?.pageCount ?? 1} | إجمالي السجلات {meta?.total ?? data.length}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setPage((value) => Math.max(1, value - 1))}>
                السابق
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((value) => value + 1)}
                disabled={Boolean(meta && meta.page >= meta.pageCount)}
              >
                التالي
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function normalizeStatus(value: unknown): StatusValue {
  if (value === 'true' || value === true) return 'ACTIVE';
  if (value === 'false' || value === false) return 'INACTIVE';
  return (value as StatusValue) ?? 'DRAFT';
}

function canRunAction(status: unknown, action: 'approve' | 'cancel') {
  const normalized = normalizeStatus(status);

  if (action === 'approve') {
    return normalized === 'DRAFT' || normalized === 'SUBMITTED';
  }

  return normalized !== 'CANCELLED' && normalized !== 'CLOSED';
}

function getApiErrorMessage(error: unknown, fallback: string) {
  if (!(error instanceof Error) || !error.message) {
    return fallback;
  }

  try {
    const parsed = JSON.parse(error.message) as {
      message?: string | string[];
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

    if (Array.isArray(parsed.message) && parsed.message.length > 0) {
      return parsed.message.join(' | ');
    }

    if (typeof parsed.message === 'string' && parsed.message.trim()) {
      return parsed.message;
    }
  } catch {
    return error.message;
  }

  return fallback;
}

function resolveListErrorTitle(error: unknown) {
  return isPermissionError(error) ? 'غير مسموح لك بهذه الشاشة' : 'تعذر جلب البيانات';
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

