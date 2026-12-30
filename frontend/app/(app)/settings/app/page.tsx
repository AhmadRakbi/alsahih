'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { AppShell } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { StateBlock } from '@/components/ui/state-block';
import { Textarea } from '@/components/ui/textarea';
import { apiGet, apiPatch, apiPost, apiUpload } from '@/lib/api';
import { cacheAppSettings, parseNumericInput, resolveAssetUrl } from '@/lib/app-settings';

type AppSettings = {
  id: string;
  appName: string;
  appTagline: string | null;
  logoUrl: string | null;
  logoDayUrl: string | null;
  logoNightUrl: string | null;
  supportPhone: string | null;
  supportEmail: string | null;
  address: string | null;
  baseCurrency: string;
  enabledCurrencies: string[];
  usdToSypRate: string | number;
  eurToSypRate: string | number;
  tryToSypRate: string | number;
  timezone: string;
  dateFormat: string;
  invoiceFooter: string | null;
  salesInvoiceTitle: string | null;
  purchaseInvoiceTitle: string | null;
  invoiceHeaderText: string | null;
  invoiceTermsText: string | null;
  invoiceSignatureText: string | null;
  invoiceAccentColor: string;
  invoiceShowLogo: boolean;
  invoiceShowAddress: boolean;
  invoiceShowContact: boolean;
  salesInvoicePrefix: string;
  purchaseInvoicePrefix: string;
  invoiceNumberPadding: string | number;
  lowStockAlertThreshold: string | number;
  highStockAlertThreshold: string | number;
  stockReminderEnabled: boolean;
  stockReminderStartTime: string;
  stockReminderIntervalHours: string | number;
  stockReminderMaxPerDay: string | number;
  productsManagerPasswordConfigured: boolean;
  profitReportPasswordConfigured: boolean;
  productsManagerPassword: string;
  profitReportPassword: string;
  currentUserPassword: string;
  moneyReferenceCurrency?: string;
  usesUsdAsReference?: boolean;
  requiresMoneyMigration?: boolean;
};

type SettingsUpdatePayload = {
  appName: string;
  appTagline?: string;
  supportPhone?: string;
  supportEmail?: string;
  address?: string;
  baseCurrency: string;
  enabledCurrencies: string[];
  usdToSypRate: number;
  eurToSypRate: number;
  tryToSypRate: number;
  timezone: string;
  dateFormat: string;
  invoiceFooter?: string;
  salesInvoiceTitle?: string;
  purchaseInvoiceTitle?: string;
  invoiceHeaderText?: string;
  invoiceTermsText?: string;
  invoiceSignatureText?: string;
  invoiceAccentColor?: string;
  invoiceShowLogo?: boolean;
  invoiceShowAddress?: boolean;
  invoiceShowContact?: boolean;
  salesInvoicePrefix?: string;
  purchaseInvoicePrefix?: string;
  invoiceNumberPadding?: number;
  lowStockAlertThreshold?: number;
  highStockAlertThreshold?: number;
  stockReminderEnabled?: boolean;
  stockReminderStartTime?: string;
  stockReminderIntervalHours?: number;
  stockReminderMaxPerDay?: number;
  productsManagerPassword?: string;
  profitReportPassword?: string;
  currentUserPassword?: string;
};

type ThemeLogoVariant = 'day' | 'night';

const currencyOptions = [
  { code: 'SYP', label: 'الليرة السورية' },
  { code: 'USD', label: 'الدولار الأمريكي' },
  { code: 'EUR', label: 'اليورو' },
  { code: 'TRY', label: 'الليرة التركية' },
];

const emptySettings: AppSettings = {
  id: '',
  appName: '',
  appTagline: '',
  logoUrl: '',
  logoDayUrl: '',
  logoNightUrl: '',
  supportPhone: '',
  supportEmail: '',
  address: '',
  baseCurrency: 'USD',
  enabledCurrencies: ['USD', 'SYP', 'EUR', 'TRY'],
  usdToSypRate: 0,
  eurToSypRate: 0,
  tryToSypRate: 0,
  timezone: 'Asia/Damascus',
  dateFormat: 'dd/MM/yyyy',
  invoiceFooter: '',
  salesInvoiceTitle: 'فاتورة مبيعات',
  purchaseInvoiceTitle: 'فاتورة شراء',
  invoiceHeaderText: '',
  invoiceTermsText: '',
  invoiceSignatureText: '',
  invoiceAccentColor: '#8B5E34',
  invoiceShowLogo: true,
  invoiceShowAddress: true,
  invoiceShowContact: true,
  salesInvoicePrefix: 'SI-',
  purchaseInvoicePrefix: 'PI-',
  invoiceNumberPadding: 3,
  lowStockAlertThreshold: 10,
  highStockAlertThreshold: 1000,
  stockReminderEnabled: true,
  stockReminderStartTime: '09:00',
  stockReminderIntervalHours: 4,
  stockReminderMaxPerDay: 3,
  productsManagerPasswordConfigured: false,
  profitReportPasswordConfigured: false,
  productsManagerPassword: '',
  profitReportPassword: '',
  currentUserPassword: '',
};

function resolveLogoPreviewSrc(path?: string | null) {
  if (!path) {
    return null;
  }

  return path.startsWith('/brand/') ? path : resolveAssetUrl(path);
}

export default function AppSettingsPage() {
  const [settings, setSettings] = useState<AppSettings>(emptySettings);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [migratingLegacyAmounts, setMigratingLegacyAmounts] = useState(false);
  const [uploadingDayLogo, setUploadingDayLogo] = useState(false);
  const [uploadingNightLogo, setUploadingNightLogo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    const loadSettings = async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await apiGet<AppSettings>('/app-settings');
        cacheAppSettings(response);
        setSettings({
          ...emptySettings,
          ...response,
        });
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : 'تعذر تحميل إعدادات التطبيق.');
      } finally {
        setLoading(false);
      }
    };

    void loadSettings();
  }, []);

  const currencySummary = useMemo(
    () =>
      currencyOptions
        .filter((currency) => settings.enabledCurrencies.includes(currency.code))
        .map((currency) => currency.label)
        .join(' | '),
    [settings.enabledCurrencies],
  );

  useEffect(() => {
    if (!settings.enabledCurrencies.length) {
      return;
    }

    if (!settings.enabledCurrencies.includes(settings.baseCurrency)) {
      setSettings((current) => ({
        ...current,
        baseCurrency: current.enabledCurrencies[0] ?? 'USD',
      }));
    }
  }, [settings.baseCurrency, settings.enabledCurrencies]);

  const handleChange = (field: keyof AppSettings, value: string) => {
    setSettings((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const handleBooleanChange = (
    field:
      | 'invoiceShowLogo'
      | 'invoiceShowAddress'
      | 'invoiceShowContact'
      | 'stockReminderEnabled',
    value: boolean,
  ) => {
    setSettings((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const toggleCurrency = (currencyCode: string) => {
    setSettings((current) => {
      const alreadyEnabled = current.enabledCurrencies.includes(currencyCode);
      const nextCurrencies = alreadyEnabled
        ? current.enabledCurrencies.filter((currency) => currency !== currencyCode)
        : [...current.enabledCurrencies, currencyCode];

      return {
        ...current,
        enabledCurrencies: nextCurrencies,
        baseCurrency:
          current.baseCurrency === currencyCode && alreadyEnabled ? nextCurrencies[0] ?? 'USD' : current.baseCurrency,
      };
    });
  };

  const handleLogoUpload =
    (variant: ThemeLogoVariant) => async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) {
        return;
      }

      if (variant === 'day') {
        setUploadingDayLogo(true);
      } else {
        setUploadingNightLogo(true);
      }
      setError(null);
      setSuccessMessage(null);

      try {
        const formData = new FormData();
        formData.append('file', file);

        const endpoint = variant === 'day' ? '/app-settings/logo/day' : '/app-settings/logo/night';
        const response = await apiUpload<{ settings: AppSettings }>(endpoint, formData);
        cacheAppSettings(response.settings);
        setSettings({
          ...emptySettings,
          ...response.settings,
        });
        setSuccessMessage(
          variant === 'day'
            ? 'تم رفع شعار الوضع النهاري وتحديث الإعدادات بنجاح.'
            : 'تم رفع شعار الوضع الليلي وتحديث الإعدادات بنجاح.',
        );
      } catch (uploadError) {
        setError(
          uploadError instanceof Error
            ? uploadError.message
            : variant === 'day'
              ? 'تعذر رفع شعار الوضع النهاري.'
              : 'تعذر رفع شعار الوضع الليلي.',
        );
      } finally {
        if (variant === 'day') {
          setUploadingDayLogo(false);
        } else {
          setUploadingNightLogo(false);
        }
        event.target.value = '';
      }
    };

  const handleLogoDelete = async (variant: ThemeLogoVariant) => {
    setSaving(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const response = await apiPatch<AppSettings>('/app-settings', {
        ...(variant === 'day'
          ? {
              logoDayUrl: '',
              logoUrl: '',
            }
          : {
              logoNightUrl: '',
            }),
      });

      cacheAppSettings(response);
      setSettings({
        ...emptySettings,
        ...response,
      });
      setSuccessMessage(
        variant === 'day' ? 'تم حذف شعار الوضع النهاري بنجاح.' : 'تم حذف شعار الوضع الليلي بنجاح.',
      );
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : variant === 'day'
            ? 'تعذر حذف شعار الوضع النهاري.'
            : 'تعذر حذف شعار الوضع الليلي.',
      );
    } finally {
      setSaving(false);
    }
  };

  const applySettingsResponse = (response: AppSettings) => {
    cacheAppSettings(response);
    setSettings({
      ...emptySettings,
      ...response,
    });
  };

  const buildSettingsPayload = (): { error: string | null; payload?: SettingsUpdatePayload } => {
    const visibleCurrencyCodes = currencyOptions.map((currency) => currency.code);
    const enabledCurrencies = Array.from(
      new Set(settings.enabledCurrencies.filter((currency) => visibleCurrencyCodes.includes(currency))),
    );
    const effectiveBaseCurrency = enabledCurrencies.includes(settings.baseCurrency)
      ? settings.baseCurrency
      : enabledCurrencies[0] ?? 'USD';
    const usdRate = parseNumericInput(settings.usdToSypRate || 0);
    const eurRate = parseNumericInput(settings.eurToSypRate || 0);
    const tryRate = parseNumericInput(settings.tryToSypRate || 0);
    const invoiceNumberPadding = Math.min(
      8,
      Math.max(2, Math.round(parseNumericInput(settings.invoiceNumberPadding))),
    );
    const invoiceAccentColor = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(
      (settings.invoiceAccentColor ?? '').trim(),
    )
      ? settings.invoiceAccentColor.trim().toUpperCase()
      : '#8B5E34';
    const lowStockAlertThreshold = Math.max(0, Math.round(parseNumericInput(settings.lowStockAlertThreshold)));
    const highStockAlertThreshold = Math.max(
      lowStockAlertThreshold + 1,
      Math.round(parseNumericInput(settings.highStockAlertThreshold)),
    );
    const stockReminderStartTime = /^([01]\d|2[0-3]):([0-5]\d)$/.test(settings.stockReminderStartTime)
      ? settings.stockReminderStartTime
      : '09:00';
    const stockReminderIntervalHours = Math.min(
      24,
      Math.max(1, Math.round(parseNumericInput(settings.stockReminderIntervalHours))),
    );
    const stockReminderMaxPerDay = Math.min(
      24,
      Math.max(1, Math.round(parseNumericInput(settings.stockReminderMaxPerDay))),
    );
    const productsManagerPassword = settings.productsManagerPassword.trim();
    const profitReportPassword = settings.profitReportPassword.trim();
    const currentUserPassword = settings.currentUserPassword.trim();
    const shouldUpdateProtectedPasswords = Boolean(productsManagerPassword || profitReportPassword);

    if (effectiveBaseCurrency === 'SYP' && usdRate <= 0) {
      return { error: 'أدخل سعر الدولار مقابل الليرة أولًا حتى يظهر العرض بالليرة السورية بشكل صحيح.' };
    }

    if (effectiveBaseCurrency === 'EUR' && (usdRate <= 0 || eurRate <= 0)) {
      return { error: 'أدخل سعر الدولار وسعر اليورو مقابل الليرة أولًا حتى يظهر العرض باليورو بشكل صحيح.' };
    }

    if (effectiveBaseCurrency === 'TRY' && (usdRate <= 0 || tryRate <= 0)) {
      return {
        error: 'أدخل سعر الدولار وسعر الليرة التركية مقابل الليرة أولًا حتى يظهر العرض بالليرة التركية بشكل صحيح.',
      };
    }

    if (shouldUpdateProtectedPasswords && !currentUserPassword) {
      return {
        error: 'أدخل كلمة سر المستخدم الحالي لتأكيد تحديث كلمات مرور إدارة المواد وتقرير الأرباح.',
      };
    }

    return {
      error: null,
      payload: {
        appName: settings.appName,
        appTagline: settings.appTagline || undefined,
        supportPhone: settings.supportPhone || undefined,
        supportEmail: settings.supportEmail || undefined,
        address: settings.address || undefined,
        baseCurrency: effectiveBaseCurrency,
        enabledCurrencies,
        usdToSypRate: usdRate,
        eurToSypRate: eurRate,
        tryToSypRate: tryRate,
        timezone: settings.timezone,
        dateFormat: settings.dateFormat,
        invoiceFooter: settings.invoiceFooter || undefined,
        salesInvoiceTitle: settings.salesInvoiceTitle || undefined,
        purchaseInvoiceTitle: settings.purchaseInvoiceTitle || undefined,
        invoiceHeaderText: settings.invoiceHeaderText || undefined,
        invoiceTermsText: settings.invoiceTermsText || undefined,
        invoiceSignatureText: settings.invoiceSignatureText || undefined,
        invoiceAccentColor,
        invoiceShowLogo: settings.invoiceShowLogo,
        invoiceShowAddress: settings.invoiceShowAddress,
        invoiceShowContact: settings.invoiceShowContact,
        salesInvoicePrefix: settings.salesInvoicePrefix || undefined,
        purchaseInvoicePrefix: settings.purchaseInvoicePrefix || undefined,
        invoiceNumberPadding,
        lowStockAlertThreshold,
        highStockAlertThreshold,
        stockReminderEnabled: settings.stockReminderEnabled,
        stockReminderStartTime,
        stockReminderIntervalHours,
        stockReminderMaxPerDay,
        ...(productsManagerPassword ? { productsManagerPassword } : {}),
        ...(profitReportPassword ? { profitReportPassword } : {}),
        ...(shouldUpdateProtectedPasswords ? { currentUserPassword } : {}),
      },
    };
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const prepared = buildSettingsPayload();
      if (prepared.error || !prepared.payload) {
        setError(prepared.error ?? 'تعذر تجهيز الإعدادات.');
        return;
      }

      const savedResponse = await apiPatch<AppSettings>('/app-settings', prepared.payload);
      applySettingsResponse(savedResponse);
      setSuccessMessage(
        prepared.payload.productsManagerPassword || prepared.payload.profitReportPassword
          ? 'تم حفظ الإعدادات الرئيسية وتحديث كلمات المرور المحمية بنجاح.'
          : 'تم حفظ الإعدادات الرئيسية بنجاح.',
      );
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'تعذر حفظ إعدادات التطبيق.');
    } finally {
      setSaving(false);
    }
  };

  const handleLegacyMigration = async () => {
    setMigratingLegacyAmounts(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const prepared = buildSettingsPayload();
      if (prepared.error || !prepared.payload) {
        setError(prepared.error ?? 'تعذر تجهيز الإعدادات قبل الترحيل.');
        return;
      }

      const savedSettings = await apiPatch<AppSettings>('/app-settings', prepared.payload);
      applySettingsResponse(savedSettings);

      const response = await apiPost<{
        alreadyMigrated?: boolean;
        migrated?: boolean;
        settings: AppSettings;
      }>('/app-settings/migrate-legacy-money-to-usd');

      applySettingsResponse(response.settings);
      setSuccessMessage(
        response.alreadyMigrated
          ? 'النظام يعمل أصلًا بمرجع الدولار، ولم يتم تنفيذ أي تحويل إضافي.'
          : 'تم حفظ الإعدادات وتحويل البيانات الحالية إلى مرجع الدولار بنجاح.',
      );
    } catch (migrationError) {
      setError(migrationError instanceof Error ? migrationError.message : 'تعذر تحويل البيانات الحالية إلى الدولار.');
    } finally {
      setMigratingLegacyAmounts(false);
    }
  };

  return (
    <AppShell
      title="الإعدادات الرئيسية"
      subtitle="إعدادات هوية النظام، العملات، أسعار الصرف، وتفاصيل التشغيل العامة."
    >
      {loading ? (
        <StateBlock title="جارٍ تحميل الإعدادات" description="يتم الآن تجهيز إعدادات التطبيق الأساسية." />
      ) : (
        <form className="space-y-6" onSubmit={handleSubmit}>
          <Card>
            <CardHeader>
              <CardTitle>هوية التطبيق</CardTitle>
              <CardDescription>تحكم باسم النظام، الشعار، وبيانات الدعم الأساسية.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <label className="text-sm font-bold text-foreground">اسم التطبيق</label>
                <Input value={settings.appName} onChange={(event) => handleChange('appName', event.target.value)} />
              </div>

              <div className="space-y-4">
                <label className="text-sm font-bold text-foreground">شعارات التطبيق</label>
                <p className="text-sm text-muted">
                  يفضّل رفع شعار أفقي بخلفية شفافة. إذا لم ترفع شعارًا ليليًا مخصصًا، سيستخدم النظام الشعار النهاري
                  تلقائيًا.
                </p>

                <div className="grid gap-4">
                  <div className="space-y-3 rounded-2xl border border-border bg-panel px-4 py-3">
                    <p className="text-sm font-bold text-foreground">شعار الوضع النهاري</p>
                    {settings.logoDayUrl || settings.logoUrl ? (
                      <div className="space-y-3">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                          <div className="flex h-24 w-full max-w-[17rem] items-center justify-center overflow-hidden rounded-2xl border border-border bg-white px-3 py-2 shadow-sm">
                            <img
                              src={resolveLogoPreviewSrc(settings.logoDayUrl || settings.logoUrl) ?? ''}
                              alt="شعار الوضع النهاري"
                              className="h-full w-full object-contain"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-foreground">تم رفع الشعار النهاري</p>
                            <p className="truncate text-xs text-muted">
                              {resolveLogoPreviewSrc(settings.logoDayUrl || settings.logoUrl)}
                            </p>
                          </div>
                        </div>
                        <div className="flex justify-end">
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            loading={saving}
                            onClick={() => handleLogoDelete('day')}
                          >
                            حذف الشعار النهاري
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-dashed border-border bg-background px-4 py-5 text-sm text-muted">
                        لم يتم رفع شعار نهاري بعد.
                      </div>
                    )}

                    <div className="rounded-2xl border border-border bg-background px-4 py-3">
                      <label className="mb-2 block text-sm font-bold text-foreground">رفع شعار نهاري</label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload('day')}
                        disabled={uploadingDayLogo}
                      />
                    </div>
                    {uploadingDayLogo ? <p className="text-sm font-bold text-accent">جارٍ رفع الشعار النهاري...</p> : null}
                  </div>

                  <div className="space-y-3 rounded-2xl border border-border bg-panel px-4 py-3">
                    <p className="text-sm font-bold text-foreground">شعار الوضع الليلي</p>
                    {settings.logoNightUrl ? (
                      <div className="space-y-3">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                          <div className="flex h-24 w-full max-w-[17rem] items-center justify-center overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 px-3 py-2 shadow-sm">
                            <img
                              src={resolveLogoPreviewSrc(settings.logoNightUrl) ?? ''}
                              alt="شعار الوضع الليلي"
                              className="h-full w-full object-contain"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-foreground">تم رفع الشعار الليلي</p>
                            <p className="truncate text-xs text-muted">{resolveLogoPreviewSrc(settings.logoNightUrl)}</p>
                          </div>
                        </div>
                        <div className="flex justify-end">
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            loading={saving}
                            onClick={() => handleLogoDelete('night')}
                          >
                            حذف الشعار الليلي
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-dashed border-border bg-background px-4 py-5 text-sm text-muted">
                        لم يتم رفع شعار ليلي بعد. سيستخدم النظام الشعار النهاري في الوضع الليلي إلى أن ترفع شعارًا
                        مخصصًا.
                      </div>
                    )}

                    <div className="rounded-2xl border border-border bg-background px-4 py-3">
                      <label className="mb-2 block text-sm font-bold text-foreground">رفع شعار ليلي</label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload('night')}
                        disabled={uploadingNightLogo}
                      />
                    </div>
                    {uploadingNightLogo ? <p className="text-sm font-bold text-accent">جارٍ رفع الشعار الليلي...</p> : null}
                  </div>
                </div>

                <p className="text-xs text-muted">الحد الأقصى 5MB. الصيغ المدعومة: صور فقط.</p>
              </div>

              <div className="space-y-2 md:col-span-2">
                <label className="text-sm font-bold text-foreground">وصف مختصر</label>
                <Input
                  value={settings.appTagline ?? ''}
                  onChange={(event) => handleChange('appTagline', event.target.value)}
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-bold text-foreground">هاتف الدعم</label>
                <Input
                  value={settings.supportPhone ?? ''}
                  onChange={(event) => handleChange('supportPhone', event.target.value)}
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-bold text-foreground">بريد الدعم</label>
                <Input
                  value={settings.supportEmail ?? ''}
                  onChange={(event) => handleChange('supportEmail', event.target.value)}
                />
              </div>

              <div className="space-y-2 md:col-span-2">
                <label className="text-sm font-bold text-foreground">العنوان</label>
                <Textarea value={settings.address ?? ''} onChange={(event) => handleChange('address', event.target.value)} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>العملة وأسعار الصرف</CardTitle>
              <CardDescription>اختر عملة العرض وحدد سعر التحويل من الليرة السورية إلى العملات الأخرى.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="rounded-2xl border border-accent/20 bg-accent-soft/15 px-4 py-4 text-sm text-foreground">
                <p className="font-bold text-accent">مرجع النظام المالي ثابت على الدولار الأمريكي.</p>
                <p className="mt-2 text-muted">
                  كل المبالغ الجديدة تُحفظ داخليًا بالدولار، ثم تُعرض بالعملة التي تختارها هنا حسب أسعار الصرف الحالية.
                </p>
              </div>
              <div className="space-y-3">
                <label className="text-sm font-bold text-foreground">العملات المفعلة</label>
                <div className="flex flex-wrap gap-3">
                  {currencyOptions.map((currency) => {
                    const isEnabled = settings.enabledCurrencies.includes(currency.code);

                    return (
                      <button
                        key={currency.code}
                        type="button"
                        onClick={() => toggleCurrency(currency.code)}
                        className={`rounded-2xl border px-4 py-2 text-sm font-bold transition ${
                          isEnabled
                            ? 'border-accent bg-accent text-white'
                            : 'border-border bg-panel text-foreground hover:bg-accent-soft/50'
                        }`}
                      >
                        {currency.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-sm text-muted">العملات النشطة حاليًا: {currencySummary || 'لا توجد عملات مفعلة.'}</p>
              </div>

              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-2">
                  <label className="text-sm font-bold text-foreground">عملة العرض</label>
                  <select
                    className="h-11 w-full rounded-2xl border border-border bg-panel px-4 text-sm text-foreground outline-none focus:border-accent"
                    value={settings.baseCurrency}
                    onChange={(event) => handleChange('baseCurrency', event.target.value)}
                  >
                    {currencyOptions
                      .filter((currency) => settings.enabledCurrencies.includes(currency.code))
                      .map((currency) => (
                        <option key={currency.code} value={currency.code}>
                          {currency.label}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-bold text-foreground">سعر الدولار مقابل الليرة</label>
                  <Input
                    type="number"
                    step="0.0001"
                    value={settings.usdToSypRate}
                    onChange={(event) => handleChange('usdToSypRate', event.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-bold text-foreground">سعر اليورو مقابل الليرة</label>
                  <Input
                    type="number"
                    step="0.0001"
                    value={settings.eurToSypRate}
                    onChange={(event) => handleChange('eurToSypRate', event.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-bold text-foreground">سعر الليرة التركية مقابل الليرة</label>
                  <Input
                    type="number"
                    step="0.0001"
                    value={settings.tryToSypRate}
                    onChange={(event) => handleChange('tryToSypRate', event.target.value)}
                  />
                </div>
              </div>

              <p className="text-sm text-muted">
                عند اختيار الدولار أو اليورو أو الليرة التركية، سيتم عرض المبالغ المالية في لوحة التحكم والجداول العامة
                حسب سعر الصرف المحدد هنا.
              </p>
              <div className="rounded-2xl border border-border bg-panel px-4 py-4">
                <p className="text-sm font-bold text-foreground">
                  {settings.requiresMoneyMigration
                    ? 'البيانات الحالية ما زالت محفوظة بالنمط القديم وتحتاج تحويلًا مرة واحدة.'
                    : 'تم اعتماد الدولار كمرجع ثابت للبيانات الحالية والجديدة.'}
                </p>
                <p className="mt-2 text-sm text-muted">
                  احفظ أسعار الصرف الصحيحة أولًا، ثم استخدم زر التحويل مرة واحدة فقط إذا كانت بياناتك القديمة مدخلة
                  على أساس الليرة السورية.
                </p>
                <div className="mt-4 flex flex-wrap justify-end gap-3">
                  <Button type="button" variant="outline" loading={migratingLegacyAmounts} onClick={handleLegacyMigration}>
                    تحويل البيانات الحالية إلى مرجع الدولار
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>تنبيهات الكميات والتذكير</CardTitle>
              <CardDescription>حدد حدود النقص والفائض، واختر نظام تذكير تلقائي يناسب عملك.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-2">
                  <label className="text-sm font-bold text-foreground">حد النقص</label>
                  <Input
                    type="number"
                    min={0}
                    value={settings.lowStockAlertThreshold}
                    onChange={(event) => handleChange('lowStockAlertThreshold', event.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-bold text-foreground">حد الفائض</label>
                  <Input
                    type="number"
                    min={1}
                    value={settings.highStockAlertThreshold}
                    onChange={(event) => handleChange('highStockAlertThreshold', event.target.value)}
                  />
                </div>

                <label className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings.stockReminderEnabled}
                    onChange={(event) => handleBooleanChange('stockReminderEnabled', event.target.checked)}
                    className="h-4 w-4 rounded border-border accent-accent"
                  />
                  تفعيل التذكير
                </label>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-2">
                  <label className="text-sm font-bold text-foreground">وقت بدء التذكير</label>
                  <Input
                    type="time"
                    value={settings.stockReminderStartTime}
                    onChange={(event) => handleChange('stockReminderStartTime', event.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-bold text-foreground">الفاصل (بالساعات)</label>
                  <Input
                    type="number"
                    min={1}
                    max={24}
                    value={settings.stockReminderIntervalHours}
                    onChange={(event) => handleChange('stockReminderIntervalHours', event.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-bold text-foreground">عدد التذكيرات يوميًا</label>
                  <Input
                    type="number"
                    min={1}
                    max={24}
                    value={settings.stockReminderMaxPerDay}
                    onChange={(event) => handleChange('stockReminderMaxPerDay', event.target.value)}
                  />
                </div>
              </div>

              <p className="text-sm text-muted">
                يمكنك متابعة المواد التي تجاوزت الحدود من تقرير <span className="font-semibold text-foreground">تنبيهات الكميات</span>.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>كلمات مرور الشاشات الحساسة</CardTitle>
              <CardDescription>
                عيّن كلمة سر مستقلة لشاشة إدارة المواد وتقرير الأرباح. هذه الكلمات ليست نفسها كلمة سر المستخدم،
                لكنها تتطلب كلمة سر المستخدم الحالي لتأكيد أي تعديل عليها.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-border bg-panel px-4 py-4">
                  <p className="text-sm font-bold text-foreground">شاشة إدارة المواد</p>
                  <p className="mt-2 text-sm text-muted">
                    {settings.productsManagerPasswordConfigured
                      ? 'تم تعيين كلمة سر لهذه الشاشة حاليًا.'
                      : 'لم يتم تعيين كلمة سر مخصصة لهذه الشاشة بعد.'}
                  </p>
                  <div className="mt-4 space-y-2">
                    <label className="text-sm font-bold text-foreground">كلمة سر جديدة لإدارة المواد</label>
                    <Input
                      type="password"
                      value={settings.productsManagerPassword}
                      onChange={(event) => handleChange('productsManagerPassword', event.target.value)}
                      placeholder="اترك الحقل فارغًا للإبقاء على الحالية"
                      autoComplete="new-password"
                    />
                  </div>
                </div>

                <div className="rounded-2xl border border-border bg-panel px-4 py-4">
                  <p className="text-sm font-bold text-foreground">تقرير الأرباح</p>
                  <p className="mt-2 text-sm text-muted">
                    {settings.profitReportPasswordConfigured
                      ? 'تم تعيين كلمة سر لهذا التقرير حاليًا.'
                      : 'لم يتم تعيين كلمة سر مخصصة لهذا التقرير بعد.'}
                  </p>
                  <div className="mt-4 space-y-2">
                    <label className="text-sm font-bold text-foreground">كلمة سر جديدة لتقرير الأرباح</label>
                    <Input
                      type="password"
                      value={settings.profitReportPassword}
                      onChange={(event) => handleChange('profitReportPassword', event.target.value)}
                      placeholder="اترك الحقل فارغًا للإبقاء على الحالية"
                      autoComplete="new-password"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-accent/20 bg-accent-soft/15 px-4 py-4">
                <p className="text-sm font-bold text-accent">تأكيد الهوية قبل الحفظ</p>
                <p className="mt-2 text-sm text-muted">
                  اكتب كلمة سر المستخدم الحالي فقط عندما تريد تغيير إحدى كلمات المرور أعلاه. ترك حقول الشاشات فارغة
                  يعني عدم تعديلها.
                </p>
                <div className="mt-4 space-y-2">
                  <label className="text-sm font-bold text-foreground">كلمة سر المستخدم الحالي</label>
                  <Input
                    type="password"
                    value={settings.currentUserPassword}
                    onChange={(event) => handleChange('currentUserPassword', event.target.value)}
                    placeholder="مطلوبة فقط عند تغيير كلمات المرور المحمية"
                    autoComplete="current-password"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>تصفير النظام</CardTitle>
              <CardDescription>
                أداة إدارية حساسة لتصفير كل بيانات التشغيل من المصدر المشترك لكل التطبيقات مع خطوات تأكيد مشددة.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <Link
                href="/admin/system-reset"
                className="inline-flex h-11 items-center justify-center rounded-2xl bg-danger px-5 text-sm font-bold text-white transition hover:opacity-90"
              >
                فتح أداة التصفير
              </Link>
              <Link
                href="/admin/backups"
                className="inline-flex h-11 items-center justify-center rounded-2xl border border-border bg-panel px-5 text-sm font-bold text-foreground transition hover:bg-accent-soft/50"
              >
                إدارة النسخ الاحتياطي والسحابي
              </Link>
            </CardContent>
          </Card>

          {error ? <StateBlock tone="danger" title="تعذر حفظ الإعدادات" description={error} /> : null}
          {successMessage ? <StateBlock tone="success" title="تم الحفظ" description={successMessage} /> : null}

          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-foreground">الإعدادات الرئيسية للتطبيق</p>
                <p className="text-sm text-muted">يمكننا لاحقًا إضافة الضرائب، الترقيم المخصص، وإعدادات أكثر تفصيلًا للفروع والطباعة.</p>
              </div>

              <Button type="submit" loading={saving}>
                حفظ الإعدادات
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>إعدادات الفاتورة والطباعة</CardTitle>
              <CardDescription>تحكم بشكل الفاتورة وترقيمها من الإعدادات الرئيسية.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="rounded-2xl border border-border bg-panel px-4 py-4">
                <p className="text-sm font-bold text-foreground">تصميم الفاتورة</p>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-foreground">عنوان فاتورة المبيعات</label>
                    <Input
                      value={settings.salesInvoiceTitle ?? ''}
                      onChange={(event) => handleChange('salesInvoiceTitle', event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-foreground">عنوان فاتورة الشراء</label>
                    <Input
                      value={settings.purchaseInvoiceTitle ?? ''}
                      onChange={(event) => handleChange('purchaseInvoiceTitle', event.target.value)}
                    />
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <label className="text-sm font-bold text-foreground">نص الترويسة</label>
                    <Input
                      value={settings.invoiceHeaderText ?? ''}
                      onChange={(event) => handleChange('invoiceHeaderText', event.target.value)}
                      placeholder="مثال: فاتورة معتمدة"
                    />
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <label className="text-sm font-bold text-foreground">شروط وملاحظات عامة</label>
                    <Textarea
                      value={settings.invoiceTermsText ?? ''}
                      onChange={(event) => handleChange('invoiceTermsText', event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-foreground">توقيع/اعتماد المحاسب</label>
                    <Input
                      value={settings.invoiceSignatureText ?? ''}
                      onChange={(event) => handleChange('invoiceSignatureText', event.target.value)}
                      placeholder="اعتماد المحاسب"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-foreground">لون الفاتورة الرئيسي</label>
                    <Input
                      value={settings.invoiceAccentColor}
                      onChange={(event) => handleChange('invoiceAccentColor', event.target.value)}
                      placeholder="#8B5E34"
                    />
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <label className="text-sm font-bold text-foreground">تذييل الفاتورة</label>
                    <Textarea
                      value={settings.invoiceFooter ?? ''}
                      onChange={(event) => handleChange('invoiceFooter', event.target.value)}
                    />
                  </div>
                </div>
                <div className="mt-4 grid gap-3 md:grid-cols-3">
                  <label className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={settings.invoiceShowLogo}
                      onChange={(event) => handleBooleanChange('invoiceShowLogo', event.target.checked)}
                      className="h-4 w-4 rounded border-border accent-accent"
                    />
                    إظهار الشعار
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={settings.invoiceShowAddress}
                      onChange={(event) => handleBooleanChange('invoiceShowAddress', event.target.checked)}
                      className="h-4 w-4 rounded border-border accent-accent"
                    />
                    إظهار العنوان
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={settings.invoiceShowContact}
                      onChange={(event) => handleBooleanChange('invoiceShowContact', event.target.checked)}
                      className="h-4 w-4 rounded border-border accent-accent"
                    />
                    إظهار التواصل
                  </label>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-panel px-4 py-4">
                <p className="text-sm font-bold text-foreground">ترقيم الفواتير</p>
                <div className="mt-4 grid gap-4 md:grid-cols-3">
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-foreground">بادئة فواتير المبيعات</label>
                    <Input
                      value={settings.salesInvoicePrefix}
                      onChange={(event) => handleChange('salesInvoicePrefix', event.target.value)}
                      placeholder="SI-"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-foreground">بادئة فواتير الشراء</label>
                    <Input
                      value={settings.purchaseInvoicePrefix}
                      onChange={(event) => handleChange('purchaseInvoicePrefix', event.target.value)}
                      placeholder="PI-"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-foreground">عدد خانات الرقم</label>
                    <Input
                      type="number"
                      min={2}
                      max={8}
                      value={settings.invoiceNumberPadding}
                      onChange={(event) => handleChange('invoiceNumberPadding', event.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <Button type="submit" loading={saving}>
                  حفظ إعدادات الفاتورة
                </Button>
              </div>
            </CardContent>
          </Card>
        </form>
      )}
    </AppShell>
  );
}



