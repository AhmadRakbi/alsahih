'use client';

import Link from 'next/link';
import { FormEvent, memo, useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PageToolbar } from '@/components/ui/page-toolbar';
import { Select } from '@/components/ui/select';
import { StateBlock } from '@/components/ui/state-block';
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { apiGet, apiPatch, apiPost } from '@/lib/api';
import { PaginatedResponse } from '@/lib/types';

type StorageLocationOption = {
  id: string;
  name: string;
  code: string;
  locationType: string;
};

type ProductsManagerRow = {
  id: string;
  code: string;
  name: string;
  origin: string | null;
  barcode: string | null;
  isActive: boolean;
  categoryName: string;
  baseUnitName: string;
  defaultPurchasePrice: number;
  defaultSalePrice: number;
  qtyOnHand: number;
  lastBalanceUpdateAt: string | null;
};

type ProductsManagerGridResponse = PaginatedResponse<ProductsManagerRow> & {
  context?: {
    storageLocationId: string | null;
    storageLocationName: string;
  };
};

type ProductsManagerBulkUpdateResponse = {
  success?: boolean;
  summary?: {
    productsUpdated?: number;
    priceUpdates?: number;
    quantityUpdates?: number;
  };
};

type RowDraft = {
  qtyOnHand: string;
  defaultPurchasePrice: string;
  defaultSalePrice: string;
};

type ProductsManagerTableRowProps = {
  row: ProductsManagerRow;
  draft: RowDraft;
  changed: boolean;
  onDraftChange: (productId: string, field: keyof RowDraft, value: string) => void;
};

const MANAGER_PASSWORD_STORAGE_KEY = 'products_manager_password';
const GRID_PAGE_SIZE = 100;

export function ProductsManagerPage() {
  const [isAuthChecked, setIsAuthChecked] = useState(false);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [managerPasswordInput, setManagerPasswordInput] = useState('');
  const [managerPassword, setManagerPassword] = useState('');

  const [locations, setLocations] = useState<StorageLocationOption[]>([]);
  const [locationsLoading, setLocationsLoading] = useState(true);
  const [selectedLocationId, setSelectedLocationId] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'warning' | 'danger'; text: string } | null>(null);
  const [rows, setRows] = useState<ProductsManagerRow[]>([]);
  const [meta, setMeta] = useState<PaginatedResponse<ProductsManagerRow>['meta'] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const rowMap = useMemo(
    () =>
      rows.reduce<Record<string, ProductsManagerRow>>((acc, row) => {
        acc[row.id] = row;
        return acc;
      }, {}),
    [rows],
  );

  useEffect(() => {
    let active = true;

    async function loadLocations() {
      try {
        setLocationsLoading(true);
        const allRows: StorageLocationOption[] = [];
        let nextPage = 1;
        let pageCount = 1;

        while (nextPage <= pageCount) {
          const response = await apiGet<PaginatedResponse<StorageLocationOption>>(
            `/storage-locations?page=${nextPage}&pageSize=100&isActive=true`,
          );

          allRows.push(...response.data);
          pageCount = response.meta.pageCount;
          nextPage += 1;
        }

        if (!active) return;

        const ordered = [...allRows].sort((first, second) => {
          if (first.locationType === second.locationType) return first.name.localeCompare(second.name);
          if (first.locationType === 'WAREHOUSE') return -1;
          if (second.locationType === 'WAREHOUSE') return 1;
          return first.locationType.localeCompare(second.locationType);
        });

        setLocations(ordered);
        setSelectedLocationId((current) => current || ordered[0]?.id || '');
      } catch (caught) {
        if (!active) return;
        setError(extractErrorMessage(caught, 'تعذر تحميل مواقع التخزين.'));
      } finally {
        if (active) {
          setLocationsLoading(false);
        }
      }
    }

    void loadLocations();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const cachedPassword =
      typeof window === 'undefined' ? '' : window.sessionStorage.getItem(MANAGER_PASSWORD_STORAGE_KEY) ?? '';

    if (!cachedPassword) {
      setIsAuthChecked(true);
      return () => {
        active = false;
      };
    }

    setManagerPasswordInput(cachedPassword);

    async function verifyCachedPassword() {
      try {
        await apiPost('/products/manager/auth', { password: cachedPassword });
        if (!active) return;
        setManagerPassword(cachedPassword);
        setIsAuthorized(true);
        setAuthError(null);
      } catch {
        if (!active) return;
        if (typeof window !== 'undefined') {
          window.sessionStorage.removeItem(MANAGER_PASSWORD_STORAGE_KEY);
        }
        setIsAuthorized(false);
      } finally {
        if (active) {
          setIsAuthChecked(true);
        }
      }
    }

    void verifyCachedPassword();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isAuthorized || !managerPassword || !selectedLocationId) {
      return;
    }

    let active = true;

    async function loadGrid() {
      try {
        setLoading(true);
        setError(null);

        const params = new URLSearchParams({
          page: String(page),
          pageSize: String(GRID_PAGE_SIZE),
          storageLocationId: selectedLocationId,
        });

        if (search.trim()) {
          params.set('search', search.trim());
        }

        const response = await apiGet<ProductsManagerGridResponse>(`/products/manager/grid?${params.toString()}`, {
          headers: buildManagerHeaders(managerPassword),
        });

        if (!active) return;

        setRows(response.data);
        setMeta(response.meta);
        setDrafts({});
      } catch (caught) {
        if (!active) return;
        setError(extractErrorMessage(caught, 'تعذر تحميل شاشة إدارة المواد المتقدمة.'));
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadGrid();

    return () => {
      active = false;
    };
  }, [isAuthorized, managerPassword, page, reloadToken, search, selectedLocationId]);

  const changedRowIds = useMemo(() => {
    const changedIds = new Set<string>();
    for (const [rowId, draft] of Object.entries(drafts)) {
      const row = rowMap[rowId];
      if (row && hasRowChanges(row, draft)) {
        changedIds.add(row.id);
      }
    }
    return changedIds;
  }, [drafts, rowMap]);

  async function handleManagerUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const password = managerPasswordInput.trim();
    if (!password) {
      setAuthError('يرجى إدخال كلمة السر أولاً.');
      return;
    }

    try {
      setAuthLoading(true);
      setAuthError(null);

      await apiPost('/products/manager/auth', { password });

      setIsAuthorized(true);
      setManagerPassword(password);
      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem(MANAGER_PASSWORD_STORAGE_KEY, password);
      }
      setMessage({
        tone: 'success',
        text: 'تم فتح شاشة الإدارة المتقدمة بنجاح.',
      });
    } catch (caught) {
      setAuthError(extractErrorMessage(caught, 'كلمة السر غير صحيحة أو غير مفعلة على الخادم.'));
    } finally {
      setAuthLoading(false);
    }
  }

  function handleLockScreen() {
    setIsAuthorized(false);
    setManagerPassword('');
    setRows([]);
    setDrafts({});
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(MANAGER_PASSWORD_STORAGE_KEY);
    }
    setMessage({
      tone: 'warning',
      text: 'تم قفل شاشة الإدارة المتقدمة.',
    });
  }

  function updateDraft(productId: string, field: keyof RowDraft, value: string) {
    const sourceRow = rowMap[productId];
    if (!sourceRow) {
      return;
    }

    setDrafts((current) => {
      const nextDraft = {
        ...(current[productId] ?? createDraftFromRow(sourceRow)),
        [field]: value,
      };

      if (!hasRowChanges(sourceRow, nextDraft)) {
        if (!(productId in current)) {
          return current;
        }

        const { [productId]: _removed, ...rest } = current;
        return rest;
      }

      return {
        ...current,
        [productId]: nextDraft,
      };
    });
  }

  function applySearch() {
    setPage(1);
    setSearch(searchInput.trim());
  }

  function resetSearch() {
    setPage(1);
    setSearch('');
    setSearchInput('');
  }

  async function handleSaveAllChanges() {
    if (!selectedLocationId) {
      setMessage({
        tone: 'warning',
        text: 'اختر موقع التخزين أولاً قبل الحفظ.',
      });
      return;
    }

    try {
      const updates = rows
        .map((row) => buildRowUpdatePayload(row, drafts[row.id]))
        .filter((item): item is NonNullable<typeof item> => Boolean(item));

      if (updates.length === 0) {
        setMessage({
          tone: 'warning',
          text: 'لا توجد تعديلات جديدة للحفظ.',
        });
        return;
      }

      setSaving(true);
      setError(null);
      setMessage(null);

      const response = await apiPatch<ProductsManagerBulkUpdateResponse>(
        '/products/manager/grid',
        {
          storageLocationId: selectedLocationId,
          updates,
        },
        {
          headers: buildManagerHeaders(managerPassword),
        },
      );

      setMessage({
        tone: 'success',
        text: `تم حفظ التعديلات بنجاح. الأسعار: ${response.summary?.priceUpdates ?? 0} | الكميات: ${response.summary?.quantityUpdates ?? 0}`,
      });
      setReloadToken((current) => current + 1);
    } catch (caught) {
      const messageText =
        caught instanceof Error && caught.message.includes('[ROW:')
          ? caught.message
          : extractErrorMessage(caught, 'تعذر حفظ التعديلات.');
      setMessage({ tone: 'danger', text: messageText });
    } finally {
      setSaving(false);
    }
  }

  if (!isAuthChecked) {
    return (
      <Card>
        <CardContent className="py-8 text-sm text-muted">جار التحقق من صلاحية شاشة الإدارة المتقدمة...</CardContent>
      </Card>
    );
  }

  if (!isAuthorized) {
    return (
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>قفل شاشة إدارة المواد المتقدمة</CardTitle>
          <CardDescription>
            أدخل كلمة السر الخاصة بهذه الشاشة. يمكنك تعيينها أو تغييرها من الإعدادات الرئيسية ضمن قسم كلمات مرور
            الشاشات الحساسة.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form className="space-y-4" onSubmit={handleManagerUnlock}>
            <Input
              type="password"
              value={managerPasswordInput}
              onChange={(event) => setManagerPasswordInput(event.target.value)}
              placeholder="أدخل كلمة السر"
              autoComplete="current-password"
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" loading={authLoading}>
                فتح الشاشة
              </Button>
              <Link href="/master/products">
                <Button type="button" variant="outline">
                  رجوع لقائمة المواد
                </Button>
              </Link>
            </div>
          </form>

          {authError ? <StateBlock title="تعذر فتح الشاشة" description={authError} tone="danger" /> : null}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <PageToolbar>
        <div className="grid flex-1 gap-3 lg:grid-cols-[minmax(0,1.5fr)_300px]">
          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                applySearch();
              }
            }}
            placeholder="ابحث باسم المادة أو صنف المادة أو المنشأ أو الكود"
          />

          <Select
            value={selectedLocationId}
            onChange={(event) => {
              setPage(1);
              setSelectedLocationId(event.target.value);
            }}
            disabled={locationsLoading}
          >
            <option value="">{locationsLoading ? 'جار تحميل المواقع...' : 'اختر موقع التخزين'}</option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {[location.name, location.code, location.locationType].filter(Boolean).join(' - ')}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex w-full flex-wrap justify-end gap-2 lg:w-auto">
          <Button type="button" variant="outline" onClick={applySearch}>
            بحث
          </Button>
          <Button type="button" variant="outline" onClick={resetSearch}>
            مسح البحث
          </Button>
          <Button type="button" variant="secondary" loading={saving} onClick={handleSaveAllChanges}>
            حفظ كل التعديلات
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setReloadToken((current) => current + 1)}
            disabled={loading}
          >
            تحديث
          </Button>
          <Button type="button" variant="danger" onClick={handleLockScreen}>
            قفل الشاشة
          </Button>
        </div>
      </PageToolbar>

      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>جدول الإدارة الشاملة للمواد</CardTitle>
          <CardDescription>
            تحرير مباشر للسعر والكمية ضمن الموقع المحدد. الصفوف التي تحتوي تعديلات غير محفوظة تظهر بحالة "غير محفوظ".
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {message ? (
            <StateBlock
              title={message.tone === 'success' ? 'تم التنفيذ' : message.tone === 'warning' ? 'تنبيه' : 'خطأ'}
              description={message.text}
              tone={message.tone}
            />
          ) : null}

          {error ? <StateBlock title="تعذر تحميل البيانات" description={error} tone="danger" /> : null}

          <TableWrapper className="bg-panel/95">
            <Table className="min-w-[1500px]">
              <THead>
                <TR>
                  <TH>الكود</TH>
                  <TH>المادة</TH>
                  <TH>صنف المادة</TH>
                  <TH>المنشأ</TH>
                  <TH>الوحدة</TH>
                  <TH>الكمية</TH>
                  <TH>سعر الشراء</TH>
                  <TH>سعر البيع</TH>
                  <TH>الحالة</TH>
                  <TH>آخر تحديث</TH>
                  <TH>التعديل</TH>
                </TR>
              </THead>
              <TBody>
                {loading ? (
                  <TR>
                    <TD colSpan={11}>
                      <div className="py-6 text-center text-sm text-muted">جار تحميل المواد...</div>
                    </TD>
                  </TR>
                ) : rows.length === 0 ? (
                  <TR>
                    <TD colSpan={11}>
                      <div className="py-6 text-center text-sm text-muted">لا توجد بيانات مطابقة.</div>
                    </TD>
                  </TR>
                ) : (
                  rows.map((row) => (
                    <ProductsManagerTableRow
                      key={row.id}
                      row={row}
                      draft={drafts[row.id] ?? createDraftFromRow(row)}
                      changed={changedRowIds.has(row.id)}
                      onDraftChange={updateDraft}
                    />
                  ))
                )}
              </TBody>
            </Table>
          </TableWrapper>

          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-accent-soft/20 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <div>
              الصفحة {meta?.page ?? 1} من {meta?.pageCount ?? 1} | إجمالي السجلات {meta?.total ?? rows.length} | صفوف
              بانتظار الحفظ {changedRowIds.size}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setPage((current) => Math.max(1, current - 1))}>
                السابق
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((current) => current + 1)}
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

function buildManagerHeaders(password: string): HeadersInit {
  return {
    'x-manager-password': password,
  };
}

const ProductsManagerTableRow = memo(
  function ProductsManagerTableRow({ row, draft, changed, onDraftChange }: ProductsManagerTableRowProps) {
    return (
      <TR className={changed ? 'bg-warning/5' : undefined}>
        <TD>{row.code}</TD>
        <TD>{row.name}</TD>
        <TD>{row.categoryName || '-'}</TD>
        <TD>{row.origin || '-'}</TD>
        <TD>{row.baseUnitName || '-'}</TD>
        <TD>
          <Input
            type="text"
            value={draft.qtyOnHand}
            onChange={(event) => onDraftChange(row.id, 'qtyOnHand', event.target.value)}
            inputMode="decimal"
            className="h-10 min-w-[130px]"
          />
        </TD>
        <TD>
          <Input
            type="text"
            value={draft.defaultPurchasePrice}
            onChange={(event) => onDraftChange(row.id, 'defaultPurchasePrice', event.target.value)}
            inputMode="decimal"
            className="h-10 min-w-[130px]"
          />
        </TD>
        <TD>
          <Input
            type="text"
            value={draft.defaultSalePrice}
            onChange={(event) => onDraftChange(row.id, 'defaultSalePrice', event.target.value)}
            inputMode="decimal"
            className="h-10 min-w-[130px]"
          />
        </TD>
        <TD>{row.isActive ? 'نشط' : 'غير نشط'}</TD>
        <TD>{row.lastBalanceUpdateAt ? formatDateTime(row.lastBalanceUpdateAt) : '-'}</TD>
        <TD>
          <span
            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
              changed ? 'bg-warning/15 text-warning' : 'bg-success/15 text-success'
            }`}
          >
            {changed ? 'غير محفوظ' : 'مطبق'}
          </span>
        </TD>
      </TR>
    );
  },
  (prevProps, nextProps) =>
    prevProps.row === nextProps.row &&
    prevProps.changed === nextProps.changed &&
    prevProps.draft.qtyOnHand === nextProps.draft.qtyOnHand &&
    prevProps.draft.defaultPurchasePrice === nextProps.draft.defaultPurchasePrice &&
    prevProps.draft.defaultSalePrice === nextProps.draft.defaultSalePrice,
);

function createDraftFromRow(row: ProductsManagerRow): RowDraft {
  return {
    qtyOnHand: formatInputNumber(row.qtyOnHand),
    defaultPurchasePrice: formatInputNumber(row.defaultPurchasePrice),
    defaultSalePrice: formatInputNumber(row.defaultSalePrice),
  };
}

function hasRowChanges(row: ProductsManagerRow, draft: RowDraft) {
  try {
    const qty = parseEditableNumber(draft.qtyOnHand, 'الكمية');
    const purchase = parseEditableNumber(draft.defaultPurchasePrice, 'سعر الشراء');
    const sale = parseEditableNumber(draft.defaultSalePrice, 'سعر البيع');

    return (
      numbersDiffer(qty, Number(row.qtyOnHand ?? 0)) ||
      numbersDiffer(purchase, Number(row.defaultPurchasePrice ?? 0)) ||
      numbersDiffer(sale, Number(row.defaultSalePrice ?? 0))
    );
  } catch {
    // Invalid in-cell value should mark row as pending changes, not crash rendering.
    return true;
  }
}

function buildRowUpdatePayload(row: ProductsManagerRow, draft?: RowDraft) {
  if (!draft) return null;

  const qty = parseEditableNumber(draft.qtyOnHand, 'الكمية');
  const purchase = parseEditableNumber(draft.defaultPurchasePrice, 'سعر الشراء');
  const sale = parseEditableNumber(draft.defaultSalePrice, 'سعر البيع');

  const payload: {
    productId: string;
    qtyOnHand?: string;
    defaultPurchasePrice?: string;
    defaultSalePrice?: string;
  } = {
    productId: row.id,
  };

  let changed = false;

  if (numbersDiffer(qty, Number(row.qtyOnHand ?? 0))) {
    payload.qtyOnHand = String(qty);
    changed = true;
  }

  if (numbersDiffer(purchase, Number(row.defaultPurchasePrice ?? 0))) {
    payload.defaultPurchasePrice = String(purchase);
    changed = true;
  }

  if (numbersDiffer(sale, Number(row.defaultSalePrice ?? 0))) {
    payload.defaultSalePrice = String(sale);
    changed = true;
  }

  return changed ? payload : null;
}

function formatInputNumber(value: number | null | undefined) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '0';
  return String(Number(value));
}

function parseEditableNumber(rawValue: string, fieldLabel: string) {
  const normalized = normalizeNumericInput(rawValue);
  if (!normalized) {
    throw new Error(`[ROW: ${fieldLabel}] القيمة مطلوبة.`);
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) {
    throw new Error(`[ROW: ${fieldLabel}] قيمة رقمية غير صحيحة.`);
  }

  if (parsed < 0) {
    throw new Error(`[ROW: ${fieldLabel}] لا يمكن إدخال قيمة سالبة.`);
  }

  return roundTo(parsed, 6);
}

function normalizeNumericInput(value: string) {
  const normalizedArabic = value
    .trim()
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));

  return normalizedArabic.replace(',', '.');
}

function roundTo(value: number, precision: number) {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
}

function numbersDiffer(left: number, right: number) {
  return Math.abs(left - right) > 0.000001;
}

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('ar-SY', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function extractErrorMessage(error: unknown, fallback: string) {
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
    return error.message;
  }

  return fallback;
}
