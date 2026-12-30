import { formatMaybeMoney } from '@/lib/app-settings';
import { getSelectFieldLabel, resolveReferenceLabel } from '@/lib/reference-display';
import { ResourceConfig } from '@/lib/types';

type ReferenceMaps = Record<string, Record<string, string>>;
type AppSettingsLike = Parameters<typeof formatMaybeMoney>[2];

type FormatDisplayValueArgs = {
  resource: ResourceConfig;
  row?: Record<string, unknown> | null;
  value: unknown;
  fieldKey: string;
  referenceMaps: ReferenceMaps;
  appSettings: AppSettingsLike;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const machineTokenPattern = /^[a-z0-9_-]{24,}$/i;
const isoDatePattern = /^\d{4}-\d{2}-\d{2}(?:[tT ][0-9:.+-]+(?:[zZ])?)?$/;

const contextualFieldCandidates: Record<string, string[]> = {
  vehicleId: ['vehicleName', 'vehicleCode', 'vehiclePlateNo', 'plateNo'],
  customerId: ['customerName', 'customerCode', 'customerMobile', 'customerPhone'],
  supplierId: ['supplierName', 'supplierCode', 'supplierMobile', 'supplierPhone'],
  sourceLocationId: ['sourceLocationName', 'sourceLocationCode'],
  destinationLocationId: ['destinationLocationName', 'destinationLocationCode'],
  returnLocationId: ['returnLocationName', 'returnLocationCode'],
  storageLocationId: ['storageLocationName', 'storageLocationCode', 'locationName', 'locationCode'],
  cashHolderId: ['cashHolderName', 'cashHolderCode'],
  paymentMethodId: ['paymentMethodName', 'paymentMethodCode', 'paymentMethodLabel'],
  distributionTripId: ['distributionTripNo', 'tripDocumentNo', 'tripNo', 'distributionTripLabel'],
  productId: [
    'productName',
    'productLabel',
    'materialName',
    'itemName',
    'displayName',
    'nameAr',
    'name',
    'productCode',
    'productSku',
  ],
  unitId: ['unitName', 'unitLabel', 'unitCode', 'unitSymbol'],
  sourceSalesInvoiceId: ['sourceSalesInvoiceNo'],
  targetSalesInvoiceId: ['targetSalesInvoiceNo'],
  purchaseInvoiceId: ['purchaseInvoiceNo'],
  targetPurchaseInvoiceId: ['targetPurchaseInvoiceNo'],
};

export function formatDisplayValue({
  resource,
  row,
  value,
  fieldKey,
  referenceMaps,
  appSettings,
}: FormatDisplayValueArgs): string {
  const formattedDate = tryFormatDateValue(value, fieldKey, appSettings?.timezone);
  if (formattedDate) {
    return formattedDate;
  }

  if (typeof value === 'boolean') {
    return value ? 'نعم' : 'لا';
  }

  if (fieldKey === 'productId' || fieldKey === 'unitId') {
    const preferredContextualLabel = resolveContextualLabel(row, fieldKey, appSettings?.timezone);
    if (preferredContextualLabel) {
      return preferredContextualLabel;
    }
  }

  const fallbackValue = formatMaybeMoney(value, fieldKey, appSettings);

  if (fieldKey in referenceMaps) {
    const resolved = resolveReferenceLabel(value, fieldKey, referenceMaps, fallbackValue);
    const cleaned = cleanDisplayValue(resolved, fieldKey, appSettings?.timezone);
    if (cleaned !== '-') {
      return cleaned;
    }
  }

  const contextualLabel = resolveContextualLabel(row, fieldKey, appSettings?.timezone);
  if (contextualLabel) {
    return contextualLabel;
  }

  const selectLabel = getSelectFieldLabel(resource, fieldKey, value);
  if (selectLabel !== '-' && selectLabel !== String(value ?? '-')) {
    return cleanDisplayValue(selectLabel, fieldKey, appSettings?.timezone);
  }

  const cleanedFallback = cleanDisplayValue(fallbackValue, fieldKey, appSettings?.timezone);
  if (cleanedFallback !== '-') {
    return cleanedFallback;
  }

  return fallbackIdentifierValue(value, fieldKey);
}

function resolveContextualLabel(
  row: Record<string, unknown> | null | undefined,
  fieldKey: string,
  timezone?: string | null,
) {
  if (!row || typeof row !== 'object') {
    return null;
  }

  const directValue = row[fieldKey];
  if (directValue && typeof directValue === 'object' && !Array.isArray(directValue)) {
    const summarized = summarizeObject(directValue as Record<string, unknown>, timezone);
    if (summarized) {
      return summarized;
    }
  }

  if (!isIdentifierField(fieldKey)) {
    return null;
  }

  const baseKey = fieldKey.endsWith('Id') ? fieldKey.slice(0, -2) : fieldKey;
  const genericCandidates = [
    `${baseKey}Name`,
    `${baseKey}Label`,
    `${baseKey}Code`,
    `${baseKey}No`,
    `${baseKey}Number`,
    `${baseKey}Title`,
  ];
  const candidates = [...(contextualFieldCandidates[fieldKey] ?? []), ...genericCandidates];

  for (const candidateKey of candidates) {
    const candidateValue = row[candidateKey];
    const normalized = normalizePrimitive(candidateValue, timezone);
    if (normalized) {
      return normalized;
    }
  }

  const baseCandidate = row[baseKey];
  if (baseCandidate && typeof baseCandidate === 'object' && !Array.isArray(baseCandidate)) {
    const summarized = summarizeObject(baseCandidate as Record<string, unknown>, timezone);
    if (summarized) {
      return summarized;
    }
  }

  return null;
}

function cleanDisplayValue(value: unknown, fieldKey: string, timezone?: string | null): string {
  if (value === null || value === undefined || value === '') {
    return '-';
  }

  if (Array.isArray(value)) {
    const parts = Array.from(
      new Set(
        value
          .map((item) => cleanDisplayValue(item, fieldKey, timezone))
          .filter((item) => item && item !== '-'),
      ),
    );
    return parts.length > 0 ? parts.join(', ') : '-';
  }

  const raw = String(value).trim();
  if (!raw) {
    return '-';
  }

  if (isIdentifierField(fieldKey) && isTechnicalToken(raw)) {
    return '-';
  }

  if (isLikelyIsoDate(raw) && (isDateField(fieldKey) || raw.includes('T'))) {
    const formatted = tryFormatDateValue(raw, fieldKey, timezone);
    if (formatted) {
      return formatted;
    }
  }

  if (raw.includes(' - ')) {
    const meaningfulParts = raw
      .split(' - ')
      .map((part) => part.trim())
      .filter((part) => part && !isTechnicalToken(part));
    if (meaningfulParts.length > 0) {
      return meaningfulParts.join(' - ');
    }
  }

  return raw;
}

function summarizeObject(record: Record<string, unknown>, timezone?: string | null) {
  const keys = [
    'documentNo',
    'nameAr',
    'name',
    'fullName',
    'title',
    'displayName',
    'categoryName',
    'origin',
    'code',
    'symbol',
    'plateNo',
    'mobile',
    'phone',
    'email',
    'documentDate',
    'tripDate',
  ];

  const parts = keys
    .map((key) => {
      const value = record[key];
      if (value === null || value === undefined || value === '') {
        return null;
      }

      if (isTechnicalToken(String(value))) {
        return null;
      }

      const formattedDate = tryFormatDateValue(value, key, timezone);
      if (formattedDate) {
        return formattedDate;
      }

      return String(value).trim() || null;
    })
    .filter((item): item is string => Boolean(item));

  const uniqueParts = Array.from(new Set(parts));
  if (uniqueParts.length === 0) {
    return null;
  }

  return uniqueParts.slice(0, 3).join(' - ');
}

function normalizePrimitive(value: unknown, timezone?: string | null) {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return null;
  }

  const raw = String(value).trim();
  if (!raw || isTechnicalToken(raw)) {
    return null;
  }

  const formattedDate = tryFormatDateValue(raw, 'value', timezone);
  return formattedDate ?? raw;
}

function tryFormatDateValue(value: unknown, fieldKey: string, timezone?: string | null) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  if (!isDateField(fieldKey) && !(typeof value === 'string' && isLikelyIsoDate(value))) {
    return null;
  }

  const date = parseDateValue(value);
  if (!date) {
    return null;
  }

  const hasTime =
    typeof value === 'string'
      ? /[tT]/.test(value) && !/T00:00:00(?:\.000)?Z?$/i.test(value)
      : fieldKey.toLowerCase().endsWith('at');

  const formatter = new Intl.DateTimeFormat('ar-SY', {
    timeZone: timezone || 'Asia/Damascus',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    ...(hasTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });

  return formatter.format(date);
}

function parseDateValue(value: unknown) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  if (typeof value === 'number') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (typeof value === 'string') {
    if (!isLikelyIsoDate(value) && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return null;
    }

    const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value;
    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  return null;
}

function isIdentifierField(fieldKey: string) {
  return fieldKey === 'id' || fieldKey.endsWith('Id');
}

function isDateField(fieldKey: string) {
  return /(?:date|at|time)$/i.test(fieldKey);
}

function isTechnicalToken(value: string) {
  return isUuid(value) || machineTokenPattern.test(value);
}

function isUuid(value: string) {
  return uuidPattern.test(value);
}

function isLikelyIsoDate(value: string) {
  return isoDatePattern.test(value);
}

function fallbackIdentifierValue(value: unknown, fieldKey: string) {
  if (isIdentifierField(fieldKey)) {
    return '-';
  }

  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }

  return '-';
}
