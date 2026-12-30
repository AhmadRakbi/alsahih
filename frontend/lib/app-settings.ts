'use client';

import { useEffect, useState } from 'react';

import { apiGet, getApiOrigin } from '@/lib/api';

export type AppSettingsSummary = {
  appName?: string | null;
  appTagline?: string | null;
  logoUrl?: string | null;
  logoDayUrl?: string | null;
  logoNightUrl?: string | null;
  supportPhone?: string | null;
  supportEmail?: string | null;
  address?: string | null;
  timezone?: string | null;
  invoiceFooter?: string | null;
  salesInvoiceTitle?: string | null;
  purchaseInvoiceTitle?: string | null;
  invoiceHeaderText?: string | null;
  invoiceTermsText?: string | null;
  invoiceSignatureText?: string | null;
  invoiceAccentColor?: string | null;
  invoiceShowLogo?: boolean | null;
  invoiceShowAddress?: boolean | null;
  invoiceShowContact?: boolean | null;
  baseCurrency: string;
  enabledCurrencies: string[];
  usdToSypRate: number | string;
  eurToSypRate: number | string;
  tryToSypRate: number | string;
  salesInvoicePrefix?: string | null;
  purchaseInvoicePrefix?: string | null;
  invoiceNumberPadding?: number | string | null;
  lowStockAlertThreshold?: number | string | null;
  highStockAlertThreshold?: number | string | null;
  stockReminderEnabled?: boolean | null;
  stockReminderStartTime?: string | null;
  stockReminderIntervalHours?: number | string | null;
  stockReminderMaxPerDay?: number | string | null;
};

const APP_SETTINGS_CACHE_KEY = 'app_settings_cache';
const APP_SETTINGS_UPDATED_EVENT = 'app-settings-updated';
const STORAGE_REFERENCE_CURRENCY = 'USD';
const DEFAULT_DAY_LOGO_PATH = '/brand/al-sahih-logo.png';
const DEFAULT_NIGHT_LOGO_PATH = '/brand/al-sahih-logo-night.png';
const fallbackTimezone = 'Asia/Damascus';
const timezoneAliasMap: Record<string, string> = {
  'Asia/Aleppo': fallbackTimezone,
};
const supportedCurrencyCodes = new Set(['SYP', 'USD', 'EUR', 'TRY']);

const fallbackAppSettings: AppSettingsSummary = {
  appName: 'برنامج الصحيح للمحاسبة والتوزيع',
  appTagline: 'واجهة أساسية سريعة وقابلة للتوسع',
  logoUrl: DEFAULT_DAY_LOGO_PATH,
  logoDayUrl: DEFAULT_DAY_LOGO_PATH,
  logoNightUrl: DEFAULT_NIGHT_LOGO_PATH,
  supportPhone: '',
  supportEmail: '',
  address: '',
  timezone: fallbackTimezone,
  invoiceFooter: 'شكراً لتعاملكم معنا',
  salesInvoiceTitle: 'فاتورة مبيعات',
  purchaseInvoiceTitle: 'فاتورة شراء',
  invoiceHeaderText: '',
  invoiceTermsText: '',
  invoiceSignatureText: 'اعتماد المحاسب',
  invoiceAccentColor: '#8B5E34',
  invoiceShowLogo: true,
  invoiceShowAddress: true,
  invoiceShowContact: true,
  baseCurrency: STORAGE_REFERENCE_CURRENCY,
  enabledCurrencies: [STORAGE_REFERENCE_CURRENCY, 'SYP', 'EUR', 'TRY'],
  usdToSypRate: 0,
  eurToSypRate: 0,
  tryToSypRate: 0,
  salesInvoicePrefix: 'SI-',
  purchaseInvoicePrefix: 'PI-',
  invoiceNumberPadding: 3,
  lowStockAlertThreshold: 10,
  highStockAlertThreshold: 1000,
  stockReminderEnabled: true,
  stockReminderStartTime: '09:00',
  stockReminderIntervalHours: 4,
  stockReminderMaxPerDay: 3,
};

let memoryCachedAppSettings: AppSettingsSummary = fallbackAppSettings;
let appSettingsRequestPromise: Promise<AppSettingsSummary> | null = null;

const currencyLabelMap: Record<string, string> = {
  SYP: 'ل.س',
  USD: '$',
  EUR: '€',
  TRY: '₺',
};

const monetaryFieldPattern =
  /(amount|price|cost|value|limit|subtotal|total|tax|discount|refund|receipts|sales|cash|credit|balance|outstanding|current|expected)/i;
const nonMonetaryFieldPattern =
  /(name|code|type|status|phone|mobile|email|address|barcode|number|document|reference|location|product|customer|supplier|vehicle|trip|operator|permission|role|user|holder)/i;

const arabicIndicDigits = '٠١٢٣٤٥٦٧٨٩';
const easternArabicIndicDigits = '۰۱۲۳۴۵۶۷۸۹';

export function normalizeAppSettings(settings?: Partial<AppSettingsSummary> | null): AppSettingsSummary {
  const normalizedLogoUrl = normalizeLogoPath(settings?.logoUrl) ?? normalizeLogoPath(settings?.logoDayUrl);
  const normalizedLogoDayUrl = normalizeLogoPath(settings?.logoDayUrl) ?? normalizeLogoPath(settings?.logoUrl);
  const effectiveDayLogoUrl = normalizedLogoDayUrl ?? fallbackAppSettings.logoDayUrl;
  const normalizedLogoNightUrl =
    normalizeLogoPath(settings?.logoNightUrl) ??
    (normalizedLogoDayUrl || normalizedLogoUrl ? effectiveDayLogoUrl : fallbackAppSettings.logoNightUrl);

  return {
    appName: settings?.appName?.trim() || fallbackAppSettings.appName,
    appTagline: settings?.appTagline?.trim() || fallbackAppSettings.appTagline,
    logoUrl: normalizedLogoUrl ?? fallbackAppSettings.logoUrl,
    logoDayUrl: effectiveDayLogoUrl,
    logoNightUrl: normalizedLogoNightUrl,
    supportPhone: settings?.supportPhone?.trim() || fallbackAppSettings.supportPhone,
    supportEmail: settings?.supportEmail?.trim() || fallbackAppSettings.supportEmail,
    address: settings?.address?.trim() || fallbackAppSettings.address,
    timezone: normalizeTimezoneValue(settings?.timezone),
    invoiceFooter: settings?.invoiceFooter?.trim() || fallbackAppSettings.invoiceFooter,
    salesInvoiceTitle: settings?.salesInvoiceTitle?.trim() || fallbackAppSettings.salesInvoiceTitle,
    purchaseInvoiceTitle: settings?.purchaseInvoiceTitle?.trim() || fallbackAppSettings.purchaseInvoiceTitle,
    invoiceHeaderText: settings?.invoiceHeaderText?.trim() || fallbackAppSettings.invoiceHeaderText,
    invoiceTermsText: settings?.invoiceTermsText?.trim() || fallbackAppSettings.invoiceTermsText,
    invoiceSignatureText: settings?.invoiceSignatureText?.trim() || fallbackAppSettings.invoiceSignatureText,
    invoiceAccentColor: settings?.invoiceAccentColor?.trim() || fallbackAppSettings.invoiceAccentColor,
    invoiceShowLogo:
      typeof settings?.invoiceShowLogo === 'boolean'
        ? settings.invoiceShowLogo
        : (fallbackAppSettings.invoiceShowLogo ?? true),
    invoiceShowAddress:
      typeof settings?.invoiceShowAddress === 'boolean'
        ? settings.invoiceShowAddress
        : (fallbackAppSettings.invoiceShowAddress ?? true),
    invoiceShowContact:
      typeof settings?.invoiceShowContact === 'boolean'
        ? settings.invoiceShowContact
        : (fallbackAppSettings.invoiceShowContact ?? true),
    baseCurrency: normalizeCurrencyCode(settings?.baseCurrency) ?? fallbackAppSettings.baseCurrency,
    enabledCurrencies:
      settings?.enabledCurrencies
        ?.map((currency) => normalizeCurrencyCode(currency))
        .filter((currency): currency is string => Boolean(currency)) ??
      fallbackAppSettings.enabledCurrencies,
    usdToSypRate: parseNumericValue(settings?.usdToSypRate),
    eurToSypRate: parseNumericValue(settings?.eurToSypRate),
    tryToSypRate: parseNumericValue(settings?.tryToSypRate),
    salesInvoicePrefix: settings?.salesInvoicePrefix?.trim() || fallbackAppSettings.salesInvoicePrefix,
    purchaseInvoicePrefix: settings?.purchaseInvoicePrefix?.trim() || fallbackAppSettings.purchaseInvoicePrefix,
    invoiceNumberPadding: Math.min(
      8,
      Math.max(
        2,
        Math.round(parseNumericValue(settings?.invoiceNumberPadding ?? fallbackAppSettings.invoiceNumberPadding)),
      ),
    ),
    lowStockAlertThreshold: Math.max(
      0,
      Math.round(
        parseNumericValue(
          settings?.lowStockAlertThreshold ?? fallbackAppSettings.lowStockAlertThreshold,
        ),
      ),
    ),
    highStockAlertThreshold: Math.max(
      Math.round(
        parseNumericValue(settings?.lowStockAlertThreshold ?? fallbackAppSettings.lowStockAlertThreshold),
      ) + 1,
      Math.round(
        parseNumericValue(
          settings?.highStockAlertThreshold ?? fallbackAppSettings.highStockAlertThreshold,
        ),
      ),
    ),
    stockReminderEnabled:
      typeof settings?.stockReminderEnabled === 'boolean'
        ? settings.stockReminderEnabled
        : (fallbackAppSettings.stockReminderEnabled ?? true),
    stockReminderStartTime: normalizeReminderStartTime(
      settings?.stockReminderStartTime ?? fallbackAppSettings.stockReminderStartTime,
    ),
    stockReminderIntervalHours: Math.min(
      24,
      Math.max(
        1,
        Math.round(
          parseNumericValue(
            settings?.stockReminderIntervalHours ?? fallbackAppSettings.stockReminderIntervalHours,
          ),
        ),
      ),
    ),
    stockReminderMaxPerDay: Math.min(
      24,
      Math.max(
        1,
        Math.round(
          parseNumericValue(settings?.stockReminderMaxPerDay ?? fallbackAppSettings.stockReminderMaxPerDay),
        ),
      ),
    ),
  };
}

export function readCachedAppSettings() {
  if (typeof window === 'undefined') {
    return memoryCachedAppSettings;
  }

  const serializedSettings = window.localStorage.getItem(APP_SETTINGS_CACHE_KEY);
  if (!serializedSettings) {
    return memoryCachedAppSettings;
  }

  try {
    const normalized = normalizeAppSettings(JSON.parse(serializedSettings) as AppSettingsSummary);
    memoryCachedAppSettings = normalized;
    return normalized;
  } catch {
    return memoryCachedAppSettings;
  }
}

export function cacheAppSettings(settings: Partial<AppSettingsSummary>) {
  const normalized = normalizeAppSettings(settings);
  memoryCachedAppSettings = normalized;

  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.setItem(APP_SETTINGS_CACHE_KEY, JSON.stringify(normalized));
  window.dispatchEvent(new CustomEvent(APP_SETTINGS_UPDATED_EVENT, { detail: normalized }));
}

async function loadSharedAppSettings() {
  if (!appSettingsRequestPromise) {
    appSettingsRequestPromise = apiGet<Partial<AppSettingsSummary>>('/app-settings')
      .then((response) => {
        const normalized = normalizeAppSettings(response);
        cacheAppSettings(normalized);
        return normalized;
      })
      .catch((error) => {
        throw error;
      })
      .finally(() => {
        appSettingsRequestPromise = null;
      });
  }

  return appSettingsRequestPromise;
}

export function useAppSettings() {
  const [settings, setSettings] = useState<AppSettingsSummary>(() => readCachedAppSettings());

  useEffect(() => {
    let active = true;

    async function loadSettings() {
      try {
        const normalized = await loadSharedAppSettings();
        if (!active) {
          return;
        }

        setSettings(normalized);
      } catch {
        if (!active) {
          return;
        }

        setSettings(readCachedAppSettings());
      }
    }

    void loadSettings();

    const handleSettingsUpdated = (event: Event) => {
      if (!active) {
        return;
      }

      const customEvent = event as CustomEvent<Partial<AppSettingsSummary>>;
      setSettings(normalizeAppSettings(customEvent.detail));
    };

    window.addEventListener(APP_SETTINGS_UPDATED_EVENT, handleSettingsUpdated);

    return () => {
      active = false;
      window.removeEventListener(APP_SETTINGS_UPDATED_EVENT, handleSettingsUpdated);
    };
  }, []);

  return settings;
}

export function formatMoney(value: unknown, settings?: Partial<AppSettingsSummary>) {
  const amount = parseNumericValue(value);
  const normalizedSettings = normalizeAppSettings(settings);
  const selectedCurrency = resolveDisplayCurrency(normalizedSettings);

  if (amount === 0) {
    const zeroFormatter = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: selectedCurrency === 'SYP' ? 0 : 2,
      maximumFractionDigits: selectedCurrency === 'SYP' ? 0 : 2,
    });

    return `${zeroFormatter.format(0)} ${currencyLabelMap[selectedCurrency] ?? selectedCurrency}`;
  }

  const converted = convertStoredUsdToDisplay(amount, selectedCurrency, normalizedSettings);
  const safeCurrency = converted.currency;
  const formatter = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: safeCurrency === 'SYP' ? 0 : 2,
    maximumFractionDigits: safeCurrency === 'SYP' ? 0 : 2,
  });

  return `${formatter.format(converted.amount)} ${currencyLabelMap[safeCurrency] ?? safeCurrency}`;
}

export function formatMaybeMoney(value: unknown, fieldKey: string, settings?: Partial<AppSettingsSummary>) {
  if (!isMonetaryField(fieldKey)) {
    return formatPlainValue(value);
  }

  return formatMoney(value, settings);
}

export function isMonetaryField(fieldKey: string) {
  return (
    monetaryFieldPattern.test(fieldKey) &&
    !nonMonetaryFieldPattern.test(fieldKey) &&
    !/rate/i.test(fieldKey) &&
    !/(^id$|Id$)/.test(fieldKey)
  );
}

export function resolveAssetUrl(path?: string | null) {
  if (!path) {
    return null;
  }

  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  return `${getApiOrigin()}${path.startsWith('/') ? path : `/${path}`}`;
}

export function normalizeTimezoneValue(timezone?: string | null) {
  const candidate = timezone?.trim() || fallbackTimezone;
  const normalized = timezoneAliasMap[candidate] ?? candidate;

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: normalized }).format(new Date());
    return normalized;
  } catch {
    return fallbackTimezone;
  }
}

export function convertStoredMoneyToDisplay(value: unknown, settings?: Partial<AppSettingsSummary>) {
  const amount = parseNumericValue(value);
  const normalizedSettings = normalizeAppSettings(settings);
  const displayCurrency = resolveDisplayCurrency(normalizedSettings);
  return convertStoredUsdToDisplay(amount, displayCurrency, normalizedSettings).amount;
}

export function convertDisplayMoneyToStored(value: unknown, settings?: Partial<AppSettingsSummary>) {
  const amount = parseNumericValue(value);
  const normalizedSettings = normalizeAppSettings(settings);
  const displayCurrency = resolveDisplayCurrency(normalizedSettings);
  return convertDisplayToStoredUsd(amount, displayCurrency, normalizedSettings);
}

export function convertDisplayMoneyToSyp(value: unknown, settings?: Partial<AppSettingsSummary>) {
  return convertDisplayMoneyToStored(value, settings);
}

function resolveDisplayCurrency(settings: AppSettingsSummary) {
  const requestedCurrency = normalizeCurrencyCode(settings.baseCurrency) ?? STORAGE_REFERENCE_CURRENCY;
  const usdToSypRate = Number(settings.usdToSypRate);
  const eurToSypRate = Number(settings.eurToSypRate);
  const tryToSypRate = Number(settings.tryToSypRate);

  if (requestedCurrency === 'SYP' && usdToSypRate > 0) {
    return 'SYP';
  }

  if (requestedCurrency === 'EUR' && usdToSypRate > 0 && eurToSypRate > 0) {
    return 'EUR';
  }

  if (requestedCurrency === 'TRY' && usdToSypRate > 0 && tryToSypRate > 0) {
    return 'TRY';
  }

  return STORAGE_REFERENCE_CURRENCY;
}

function convertStoredUsdToDisplay(amount: number, currency: string, settings: AppSettingsSummary) {
  const usdToSypRate = Number(settings.usdToSypRate);
  const eurToSypRate = Number(settings.eurToSypRate);
  const tryToSypRate = Number(settings.tryToSypRate);

  if (currency === 'SYP' && usdToSypRate > 0) {
    return { amount: amount * usdToSypRate, currency: 'SYP' };
  }

  if (currency === 'EUR' && usdToSypRate > 0 && eurToSypRate > 0) {
    return { amount: (amount * usdToSypRate) / eurToSypRate, currency: 'EUR' };
  }

  if (currency === 'TRY' && usdToSypRate > 0 && tryToSypRate > 0) {
    return { amount: (amount * usdToSypRate) / tryToSypRate, currency: 'TRY' };
  }

  return { amount, currency: STORAGE_REFERENCE_CURRENCY };
}

function convertDisplayToStoredUsd(amount: number, currency: string, settings: AppSettingsSummary) {
  const usdToSypRate = Number(settings.usdToSypRate);
  const eurToSypRate = Number(settings.eurToSypRate);
  const tryToSypRate = Number(settings.tryToSypRate);

  if (currency === 'SYP' && usdToSypRate > 0) {
    return amount / usdToSypRate;
  }

  if (currency === 'EUR' && usdToSypRate > 0 && eurToSypRate > 0) {
    return (amount * eurToSypRate) / usdToSypRate;
  }

  if (currency === 'TRY' && usdToSypRate > 0 && tryToSypRate > 0) {
    return (amount * tryToSypRate) / usdToSypRate;
  }

  return amount;
}

function normalizeCurrencyCode(currency?: string | null) {
  if (!currency) {
    return null;
  }

  const normalized = currency.toUpperCase().trim();
  return supportedCurrencyCodes.has(normalized) ? normalized : null;
}

function normalizeReminderStartTime(value?: string | null) {
  const normalized = value?.trim() ?? '';
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(normalized) ? normalized : '09:00';
}

export function parseNumericInput(value: unknown) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }

  if (typeof value === 'string') {
    const normalized = value
      .trim()
      .replace(/[٠-٩]/g, (digit) => String(arabicIndicDigits.indexOf(digit)))
      .replace(/[۰-۹]/g, (digit) => String(easternArabicIndicDigits.indexOf(digit)))
      .replace(/٬/g, '')
      .replace(/,/g, '')
      .replace(/٫/g, '.');

    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  return 0;
}

function parseNumericValue(value: unknown) {
  return parseNumericInput(value);
}

function normalizeLogoPath(value?: string | null) {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function formatPlainValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '-';
  }

  if (Array.isArray(value)) {
    const parts = Array.from(
      new Set(
        value
          .map((item) => formatPlainValue(item))
          .filter((item) => item && item !== '-'),
      ),
    );

    return parts.length > 0 ? parts.join('، ') : '-';
  }

  if (typeof value === 'object') {
    const parts = collectReadableParts(value as Record<string, unknown>);
    if (parts.length > 0) {
      return parts.join(' - ');
    }

    const recordId = (value as Record<string, unknown>).id;
    if (typeof recordId === 'string' && recordId.trim()) {
      return recordId;
    }

    return '-';
  }

  return String(value);
}

function collectReadableParts(record: Record<string, unknown>): string[] {
  const preferredKeys = [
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
  ];

  return Array.from(
    new Set(
      preferredKeys.flatMap((key) => {
        const value = record[key];

        if (typeof value === 'string' || typeof value === 'number') {
          const normalized = String(value).trim();
          return normalized ? [normalized] : [];
        }

        return [];
      }),
    ),
  );
}
