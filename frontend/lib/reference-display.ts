import { apiGet } from '@/lib/api';
import { PaginatedResponse, ResourceConfig, ResourceField } from '@/lib/types';

type ReferenceLookupConfig = {
  path: string;
  labelKeys: string[];
  pageSize?: number;
};

type ReferenceLabelMaps = Record<string, Record<string, string>>;

const knownReferenceConfigs: Record<string, ReferenceLookupConfig> = {
  vehicleId: { path: '/vehicles', labelKeys: ['name', 'code', 'plateNo'] },
  defaultDriverId: { path: '/operators', labelKeys: ['name', 'code', 'operatorType'] },
  defaultSalesRepId: { path: '/operators', labelKeys: ['name', 'code', 'operatorType'] },
  salesRepId: { path: '/operators', labelKeys: ['name', 'code', 'operatorType'] },
  driverId: { path: '/operators', labelKeys: ['name', 'code', 'operatorType'] },
  customerId: { path: '/customers', labelKeys: ['name', 'code', 'mobile'] },
  supplierId: { path: '/suppliers', labelKeys: ['name', 'code', 'mobile'] },
  sourceLocationId: { path: '/storage-locations', labelKeys: ['name', 'code', 'locationType'] },
  destinationLocationId: { path: '/storage-locations', labelKeys: ['name', 'code', 'locationType'] },
  returnLocationId: { path: '/storage-locations', labelKeys: ['name', 'code', 'locationType'] },
  storageLocationId: { path: '/storage-locations', labelKeys: ['name', 'code', 'locationType'] },
  sourceSalesInvoiceId: { path: '/sales-invoices', labelKeys: ['documentNo', 'customerId', 'totalAmount'] },
  targetSalesInvoiceId: { path: '/sales-invoices', labelKeys: ['documentNo', 'customerId', 'totalAmount'] },
  purchaseInvoiceId: { path: '/purchase-invoices', labelKeys: ['documentNo', 'supplierId', 'totalAmount'] },
  targetPurchaseInvoiceId: { path: '/purchase-invoices', labelKeys: ['documentNo', 'supplierId', 'totalAmount'] },
  distributionTripId: { path: '/distribution-trips', labelKeys: ['documentNo', 'tripDate'] },
  cashHolderId: { path: '/cash-holders', labelKeys: ['name', 'code', 'holderType'] },
  paymentMethodId: { path: '/payment-methods', labelKeys: ['name', 'code', 'methodType'] },
  productId: { path: '/products', labelKeys: ['name', 'categoryName', 'origin', 'code'] },
  unitId: { path: '/units', labelKeys: ['name', 'code', 'symbol'] },
  reasonCodeId: { path: '/reason-codes', labelKeys: ['name', 'code', 'reasonType'] },
};

export function getReferenceFieldConfigs(resource: ResourceConfig) {
  const resourceReferenceFields = [...resource.fields, ...(resource.lineFields ?? [])].filter(
    (field): field is Extract<ResourceField, { type: 'reference' }> => field.type === 'reference',
  );

  const configMap: Record<string, ReferenceLookupConfig> = {};

  for (const field of resourceReferenceFields) {
    configMap[field.name] = {
      path: field.optionsPath,
      labelKeys: field.optionLabelKeys,
      pageSize: field.pageSize ?? 200,
    };
  }

  for (const [fieldKey, config] of Object.entries(knownReferenceConfigs)) {
    if (!configMap[fieldKey]) {
      configMap[fieldKey] = config;
    }
  }

  return configMap;
}

export async function loadReferenceLabelMaps(resource: ResourceConfig): Promise<ReferenceLabelMaps> {
  const configs = getReferenceFieldConfigs(resource);
  const entries = await Promise.all(
    Object.entries(configs).map(async ([fieldName, config]) => {
      try {
        const fieldMap = await loadPagedReferenceMap(config);

        return [fieldName, fieldMap] as const;
      } catch {
        return [fieldName, {}] as const;
      }
    }),
  );

  return Object.fromEntries(entries);
}

export function buildReferenceLabel(item: Record<string, unknown>, keys: string[]) {
  const permissionLabel = buildPermissionReferenceLabel(item, keys);
  if (permissionLabel) {
    return permissionLabel;
  }

  const parts = keys
    .map((key) => item[key])
    .filter((value): value is string | number => value !== null && value !== undefined && value !== '')
    .map((value) => String(value));

  return parts.join(' - ');
}

function buildPermissionReferenceLabel(item: Record<string, unknown>, keys: string[]) {
  if (!keys.includes('moduleName') || !keys.includes('actionName')) {
    return null;
  }

  const moduleName = typeof item.moduleName === 'string' ? item.moduleName.trim() : '';
  const actionName = typeof item.actionName === 'string' ? item.actionName.trim() : '';
  if (!moduleName || !actionName) {
    return null;
  }

  const moduleLabel = permissionModuleLabels[moduleName] ?? moduleName;
  const actionLabel = permissionActionLabels[actionName] ?? actionName;
  return `${moduleLabel} - ${actionLabel}`;
}

const permissionActionLabels: Record<string, string> = {
  view: 'عرض',
  create: 'إنشاء',
  approve: 'اعتماد',
  cancel: 'إلغاء',
  export: 'تصدير',
  print: 'طباعة',
};

const permissionModuleLabels: Record<string, string> = {
  auth: 'المصادقة',
  users: 'المستخدمون',
  products: 'المواد',
  suppliers: 'الموردون',
  customers: 'العملاء',
  'storage-locations': 'مواقع التخزين',
  operators: 'المشغلون',
  'cash-holders': 'الحافظات النقدية',
  'payment-methods': 'طرق الدفع',
  vehicles: 'السيارات',
  'distribution-trips': 'الرحلات',
  'purchase-invoices': 'فواتير الشراء',
  'supplier-payment-vouchers': 'دفعات الموردين',
  'expense-vouchers': 'سندات المصاريف',
  'stock-transfer-vouchers': 'التحويلات المخزنية',
  'sales-invoices': 'فواتير المبيعات',
  'receipt-vouchers': 'سندات القبض',
  'sales-return-vouchers': 'مرتجعات المبيعات',
  'inventory-count-documents': 'مستندات الجرد',
  'stock-adjustment-vouchers': 'تسويات المخزون',
  'vehicle-settlements': 'تسويات السيارات',
  'opening-balances': 'الأرصدة الافتتاحية',
  'approval-actions': 'سجل الاعتمادات',
  'document-attachments': 'مرفقات المستندات',
  reports: 'التقارير',
  sequences: 'التسلسل التلقائي',
};

async function loadPagedReferenceMap(config: ReferenceLookupConfig) {
  const fieldMap: Record<string, string> = {};
  const pageSize = config.pageSize ?? 200;
  const maxPages = 30;
  let currentPage = 1;
  let pageCount = 1;

  while (currentPage <= pageCount && currentPage <= maxPages) {
    const response = await apiGet<PaginatedResponse<Record<string, unknown>>>(
      `${config.path}?page=${currentPage}&pageSize=${pageSize}`,
    );

    for (const item of response.data) {
      const id = item.id;
      if (typeof id !== 'string' || !id.trim()) {
        continue;
      }

      fieldMap[id] = buildReferenceLabel(item, config.labelKeys);
    }

    pageCount = Math.max(response.meta?.pageCount ?? 1, 1);
    currentPage += 1;
  }

  return fieldMap;
}

export function resolveReferenceLabel(
  value: unknown,
  fieldKey: string,
  referenceMaps: ReferenceLabelMaps,
  fallback?: string,
): string {
  if (value === null || value === undefined || value === '') {
    return fallback ?? '-';
  }

  if (Array.isArray(value)) {
    const parts = value
      .map((item) => resolveReferenceLabel(item, fieldKey, referenceMaps, fallback))
      .filter((item) => item && item !== '-');

    return parts.length > 0 ? Array.from(new Set(parts)).join('، ') : fallback ?? '-';
  }

  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const recordId = typeof record.id === 'string' ? record.id : '';

    if (recordId && referenceMaps[fieldKey]?.[recordId]) {
      return referenceMaps[fieldKey][recordId];
    }

    const nestedLabel = buildReferenceLabel(record, [
      'documentNo',
      'name',
      'fullName',
      'title',
      'code',
      'plateNo',
      'symbol',
      'mobile',
      'phone',
      'email',
    ]);

    if (nestedLabel) {
      return nestedLabel;
    }

    return fallback ?? recordId ?? '-';
  }

  const normalized = String(value);
  return referenceMaps[fieldKey]?.[normalized] ?? fallback ?? normalized;
}

export function getLineFieldLabel(resource: ResourceConfig, key: string) {
  const matchedField = resource.lineFields?.find((field) => field.name === key);
  return matchedField?.label ?? fallbackFieldLabels[key] ?? key;
}

export function getSelectFieldLabel(resource: ResourceConfig, key: string, value: unknown) {
  if (value === null || value === undefined || value === '') {
    return '-';
  }

  const normalized = String(value);
  const matchedField = [...resource.fields, ...(resource.lineFields ?? [])].find(
    (field): field is Extract<ResourceField, { type: 'select' }> => field.name === key && field.type === 'select',
  );

  return matchedField?.options.find((option) => option.value === normalized)?.label ?? normalized;
}

const fallbackFieldLabels: Record<string, string> = {
  productId: 'المادة',
  lineNo: 'السطر',
  unitId: 'الوحدة',
  qty: 'الكمية',
  unitPrice: 'سعر الوحدة',
  discountAmount: 'الحسم',
  taxAmount: 'الضريبة',
  lineTotal: 'إجمالي السطر',
  totalAmount: 'الإجمالي',
  netAmount: 'الصافي',
  subtotalAmount: 'الإجمالي قبل الحسم',
  signedAmount: 'المبلغ',
  signedQty: 'الكمية',
  adjustmentDirection: 'اتجاه التسوية',
  notes: 'الملاحظات',
};
