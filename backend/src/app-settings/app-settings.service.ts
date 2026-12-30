import { BadRequestException, Injectable } from '@nestjs/common';
import { AppSetting, Prisma } from '@prisma/client';
import { PasswordService } from '../auth/password.service';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateAppSettingsDto } from './dto/update-app-settings.dto';

const APP_SETTINGS_SINGLETON_KEY = 'default';
const USD_REFERENCE_CURRENCY = 'USD';
const USD_STORAGE_MARKER = '__USD_STORAGE__';
const SUPPORTED_DISPLAY_CURRENCIES = new Set(['SYP', 'USD', 'EUR', 'TRY']);
const DEFAULT_INVOICE_ACCENT_COLOR = '#8B5E34';
const DEFAULT_SALES_INVOICE_TITLE = 'فاتورة مبيعات';
const DEFAULT_PURCHASE_INVOICE_TITLE = 'فاتورة شراء';
const DEFAULT_SALES_INVOICE_PREFIX = 'SI-';
const DEFAULT_PURCHASE_INVOICE_PREFIX = 'PI-';
const DEFAULT_INVOICE_NUMBER_PADDING = 3;
const DEFAULT_LOW_STOCK_ALERT_THRESHOLD = 10;
const DEFAULT_HIGH_STOCK_ALERT_THRESHOLD = 1000;
const DEFAULT_STOCK_REMINDER_START_TIME = '09:00';
const DEFAULT_STOCK_REMINDER_INTERVAL_HOURS = 4;
const DEFAULT_STOCK_REMINDER_MAX_PER_DAY = 3;
const DEFAULT_ENABLED_CURRENCIES = [USD_REFERENCE_CURRENCY, 'SYP', 'EUR', 'TRY'];

type MoneyColumn = {
  name: string;
  scale: number;
  nullable?: boolean;
};

const legacyMoneyMigrationPlan: Array<{ table: string; columns: MoneyColumn[] }> = [
  {
    table: 'products',
    columns: [
      { name: 'default_purchase_price', scale: 6, nullable: true },
      { name: 'default_sale_price', scale: 6, nullable: true },
      { name: 'min_sale_price', scale: 6, nullable: true },
    ],
  },
  {
    table: 'customers',
    columns: [{ name: 'credit_limit', scale: 2 }],
  },
  {
    table: 'opening_balance_lines',
    columns: [{ name: 'signed_amount', scale: 2, nullable: true }],
  },
  {
    table: 'vehicle_settlements',
    columns: [
      { name: 'expected_cash_amount', scale: 2 },
      { name: 'actual_cash_amount', scale: 2 },
      { name: 'cash_difference_amount', scale: 2 },
    ],
  },
  {
    table: 'purchase_invoices',
    columns: [
      { name: 'subtotal_amount', scale: 2 },
      { name: 'discount_amount', scale: 2 },
      { name: 'tax_amount', scale: 2 },
      { name: 'total_amount', scale: 2 },
      { name: 'settled_amount', scale: 2 },
      { name: 'outstanding_amount', scale: 2 },
    ],
  },
  {
    table: 'purchase_invoice_lines',
    columns: [
      { name: 'unit_price', scale: 6 },
      { name: 'discount_amount', scale: 2 },
      { name: 'line_total', scale: 2 },
    ],
  },
  {
    table: 'supplier_payment_vouchers',
    columns: [
      { name: 'total_amount', scale: 2 },
      { name: 'allocated_amount', scale: 2 },
      { name: 'unallocated_amount', scale: 2 },
    ],
  },
  {
    table: 'supplier_payment_allocations',
    columns: [{ name: 'allocated_amount', scale: 2 }],
  },
  {
    table: 'sales_invoices',
    columns: [
      { name: 'subtotal_amount', scale: 2 },
      { name: 'discount_amount', scale: 2 },
      { name: 'tax_amount', scale: 2 },
      { name: 'total_amount', scale: 2 },
      { name: 'cash_amount', scale: 2 },
      { name: 'credit_amount', scale: 2 },
      { name: 'settled_amount', scale: 2 },
      { name: 'outstanding_amount', scale: 2 },
    ],
  },
  {
    table: 'sales_invoice_lines',
    columns: [
      { name: 'unit_price', scale: 6 },
      { name: 'discount_amount', scale: 2 },
      { name: 'line_total', scale: 2 },
    ],
  },
  {
    table: 'receipt_vouchers',
    columns: [
      { name: 'total_amount', scale: 2 },
      { name: 'allocated_amount', scale: 2 },
      { name: 'unallocated_amount', scale: 2 },
    ],
  },
  {
    table: 'receipt_allocations',
    columns: [{ name: 'allocated_amount', scale: 2 }],
  },
  {
    table: 'sales_return_vouchers',
    columns: [
      { name: 'total_amount', scale: 2 },
      { name: 'cash_refund_amount', scale: 2 },
      { name: 'credit_amount', scale: 2 },
    ],
  },
  {
    table: 'sales_return_lines',
    columns: [
      { name: 'unit_price', scale: 6 },
      { name: 'line_total', scale: 2 },
    ],
  },
  {
    table: 'stock_adjustment_lines',
    columns: [
      { name: 'unit_cost', scale: 6, nullable: true },
      { name: 'line_value', scale: 2, nullable: true },
    ],
  },
  {
    table: 'stock_ledger_entries',
    columns: [
      { name: 'unit_cost', scale: 6, nullable: true },
      { name: 'line_value', scale: 2, nullable: true },
    ],
  },
  {
    table: 'customer_ledger_entries',
    columns: [{ name: 'amount', scale: 2 }],
  },
  {
    table: 'supplier_ledger_entries',
    columns: [{ name: 'amount', scale: 2 }],
  },
  {
    table: 'cash_ledger_entries',
    columns: [
      { name: 'amount', scale: 2 },
      { name: 'signed_amount', scale: 2 },
    ],
  },
  {
    table: 'vehicle_custody_ledger_entries',
    columns: [
      { name: 'amount_in', scale: 2, nullable: true },
      { name: 'amount_out', scale: 2, nullable: true },
      { name: 'signed_amount', scale: 2, nullable: true },
    ],
  },
  {
    table: 'customer_balances',
    columns: [{ name: 'outstanding_amount', scale: 2 }],
  },
  {
    table: 'supplier_balances',
    columns: [{ name: 'outstanding_amount', scale: 2 }],
  },
  {
    table: 'cash_balances',
    columns: [{ name: 'current_amount', scale: 2 }],
  },
  {
    table: 'vehicle_custody_balances',
    columns: [{ name: 'amount_balance', scale: 2, nullable: true }],
  },
];

@Injectable()
export class AppSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
  ) {}

  async getSettings() {
    const settings = await this.ensureSettingsRow();
    return this.toClientSettings(settings);
  }

  async updateSettings(dto: UpdateAppSettingsDto, actorUserId?: string) {
    const currentSettings = await this.ensureSettingsRow();
    const {
      currentUserPassword,
      productsManagerPassword,
      profitReportPassword,
      ...settingsUpdate
    } = dto;
    const normalizedProductsManagerPassword = this.normalizeProtectedScreenPassword(productsManagerPassword);
    const normalizedProfitReportPassword = this.normalizeProtectedScreenPassword(profitReportPassword);
    const shouldUpdateProtectedPasswords = Boolean(
      normalizedProductsManagerPassword || normalizedProfitReportPassword,
    );

    if (shouldUpdateProtectedPasswords) {
      await this.assertCurrentUserPassword(actorUserId, currentUserPassword);
    }

    const visibleCurrencies = this.getVisibleEnabledCurrencies(
      settingsUpdate.enabledCurrencies ?? currentSettings.enabledCurrencies,
    );
    const hasUsdStorageMarker = this.usesUsdReferenceStorage(currentSettings);
    const requestedBaseCurrency = this.normalizeDisplayCurrency(
      settingsUpdate.baseCurrency ?? currentSettings.baseCurrency,
    );
    const nextBaseCurrency =
      requestedBaseCurrency && visibleCurrencies.includes(requestedBaseCurrency)
        ? requestedBaseCurrency
        : visibleCurrencies[0] ?? USD_REFERENCE_CURRENCY;
    const normalizedSalesInvoiceTitle = this.normalizeRequiredText(
      dto.salesInvoiceTitle,
      currentSettings.salesInvoiceTitle,
      DEFAULT_SALES_INVOICE_TITLE,
    );
    const normalizedPurchaseInvoiceTitle = this.normalizeRequiredText(
      dto.purchaseInvoiceTitle,
      currentSettings.purchaseInvoiceTitle,
      DEFAULT_PURCHASE_INVOICE_TITLE,
    );
    const normalizedInvoiceAccentColor = this.normalizeInvoiceAccentColor(
      settingsUpdate.invoiceAccentColor ?? currentSettings.invoiceAccentColor,
    );
    const normalizedSalesInvoicePrefix = this.normalizeSequencePrefix(
      settingsUpdate.salesInvoicePrefix ?? currentSettings.salesInvoicePrefix,
      DEFAULT_SALES_INVOICE_PREFIX,
    );
    const normalizedPurchaseInvoicePrefix = this.normalizeSequencePrefix(
      settingsUpdate.purchaseInvoicePrefix ?? currentSettings.purchaseInvoicePrefix,
      DEFAULT_PURCHASE_INVOICE_PREFIX,
    );
    const normalizedInvoiceNumberPadding = this.normalizeInvoiceNumberPadding(
      settingsUpdate.invoiceNumberPadding ?? currentSettings.invoiceNumberPadding,
    );
    const normalizedLowStockAlertThreshold = this.normalizeLowStockAlertThreshold(
      settingsUpdate.lowStockAlertThreshold ?? currentSettings.lowStockAlertThreshold,
    );
    const normalizedHighStockAlertThreshold = this.normalizeHighStockAlertThreshold(
      settingsUpdate.highStockAlertThreshold ?? currentSettings.highStockAlertThreshold,
      normalizedLowStockAlertThreshold,
    );
    const normalizedStockReminderStartTime = this.normalizeReminderStartTime(
      settingsUpdate.stockReminderStartTime ?? currentSettings.stockReminderStartTime,
    );
    const normalizedStockReminderIntervalHours = this.normalizeReminderIntervalHours(
      settingsUpdate.stockReminderIntervalHours ?? currentSettings.stockReminderIntervalHours,
    );
    const normalizedStockReminderMaxPerDay = this.normalizeReminderMaxPerDay(
      settingsUpdate.stockReminderMaxPerDay ?? currentSettings.stockReminderMaxPerDay,
    );
    const normalizedLogoDayUrl = settingsUpdate.logoDayUrl ?? settingsUpdate.logoUrl;
    const normalizedLogoUrl = settingsUpdate.logoUrl ?? settingsUpdate.logoDayUrl;
    const [productsManagerPasswordHash, profitReportPasswordHash] = await Promise.all([
      normalizedProductsManagerPassword
        ? this.passwordService.hash(normalizedProductsManagerPassword)
        : Promise.resolve<string | undefined>(undefined),
      normalizedProfitReportPassword
        ? this.passwordService.hash(normalizedProfitReportPassword)
        : Promise.resolve<string | undefined>(undefined),
    ]);

    const updated = await this.prisma.appSetting.update({
      where: { id: currentSettings.id },
      data: {
        ...settingsUpdate,
        logoDayUrl: normalizedLogoDayUrl,
        logoUrl: normalizedLogoUrl,
        enabledCurrencies: settingsUpdate.enabledCurrencies
          ? hasUsdStorageMarker
            ? [...visibleCurrencies, USD_STORAGE_MARKER]
            : visibleCurrencies
          : undefined,
        baseCurrency: nextBaseCurrency,
        salesInvoiceTitle: normalizedSalesInvoiceTitle,
        purchaseInvoiceTitle: normalizedPurchaseInvoiceTitle,
        invoiceHeaderText: this.normalizeOptionalText(
          settingsUpdate.invoiceHeaderText,
          currentSettings.invoiceHeaderText,
        ),
        invoiceTermsText: this.normalizeOptionalText(
          settingsUpdate.invoiceTermsText,
          currentSettings.invoiceTermsText,
        ),
        invoiceSignatureText: this.normalizeOptionalText(
          settingsUpdate.invoiceSignatureText,
          currentSettings.invoiceSignatureText,
        ),
        invoiceAccentColor: normalizedInvoiceAccentColor,
        invoiceShowLogo: settingsUpdate.invoiceShowLogo ?? currentSettings.invoiceShowLogo,
        invoiceShowAddress: settingsUpdate.invoiceShowAddress ?? currentSettings.invoiceShowAddress,
        invoiceShowContact: settingsUpdate.invoiceShowContact ?? currentSettings.invoiceShowContact,
        salesInvoicePrefix: normalizedSalesInvoicePrefix,
        purchaseInvoicePrefix: normalizedPurchaseInvoicePrefix,
        invoiceNumberPadding: normalizedInvoiceNumberPadding,
        lowStockAlertThreshold: normalizedLowStockAlertThreshold,
        highStockAlertThreshold: normalizedHighStockAlertThreshold,
        stockReminderEnabled: settingsUpdate.stockReminderEnabled ?? currentSettings.stockReminderEnabled,
        stockReminderStartTime: normalizedStockReminderStartTime,
        stockReminderIntervalHours: normalizedStockReminderIntervalHours,
        stockReminderMaxPerDay: normalizedStockReminderMaxPerDay,
        productsManagerPasswordHash,
        profitReportPasswordHash,
        updatedBy: actorUserId ?? currentSettings.updatedBy,
      },
    });

    return this.toClientSettings(updated);
  }

  async updateLogoUrl(logoUrl: string) {
    return this.updateLogoDayUrl(logoUrl);
  }

  async updateLogoDayUrl(logoDayUrl: string) {
    const currentSettings = await this.ensureSettingsRow();
    const updated = await this.prisma.appSetting.update({
      where: { id: currentSettings.id },
      data: {
        logoUrl: logoDayUrl,
        logoDayUrl,
      },
    });

    return this.toClientSettings(updated);
  }

  async updateLogoNightUrl(logoNightUrl: string) {
    const currentSettings = await this.ensureSettingsRow();
    const updated = await this.prisma.appSetting.update({
      where: { id: currentSettings.id },
      data: {
        logoNightUrl,
      },
    });

    return this.toClientSettings(updated);
  }

  async migrateLegacyMoneyStorageToUsd() {
    const currentSettings = await this.ensureSettingsRow();

    if (this.usesUsdReferenceStorage(currentSettings)) {
      return {
        alreadyMigrated: true,
        migrated: false,
        settings: this.toClientSettings(currentSettings),
      };
    }

    const usdToSypRate = Number(currentSettings.usdToSypRate ?? 0);
    if (!(usdToSypRate > 0)) {
      throw new BadRequestException('حدد سعر الدولار مقابل الليرة أولًا قبل تحويل البيانات الحالية.');
    }

    const migratedSettings = await this.prisma.$transaction(async (tx) => {
      for (const item of legacyMoneyMigrationPlan) {
        await tx.$executeRaw(
          Prisma.sql`UPDATE ${Prisma.raw(this.quoteIdentifier(item.table))} SET ${Prisma.join(
            item.columns.map((column) => this.buildUsdMigrationClause(column, usdToSypRate)),
            ', ',
          )}`,
        );
      }

      await tx.$executeRaw(
        Prisma.sql`UPDATE ${Prisma.raw(this.quoteIdentifier('customer_ledger_entries'))} SET ${Prisma.raw(this.quoteIdentifier('currency_code'))} = ${USD_REFERENCE_CURRENCY}`,
      );
      await tx.$executeRaw(
        Prisma.sql`UPDATE ${Prisma.raw(this.quoteIdentifier('supplier_ledger_entries'))} SET ${Prisma.raw(this.quoteIdentifier('currency_code'))} = ${USD_REFERENCE_CURRENCY}`,
      );

      return tx.appSetting.update({
        where: { id: currentSettings.id },
        data: {
          enabledCurrencies: [
            ...this.getVisibleEnabledCurrencies(currentSettings.enabledCurrencies),
            USD_STORAGE_MARKER,
          ],
        },
      });
    });

    return {
      alreadyMigrated: false,
      migrated: true,
      rateUsed: usdToSypRate,
      settings: this.toClientSettings(migratedSettings),
    };
  }

  private async ensureSettingsRow() {
    return this.prisma.appSetting.upsert({
      where: { singletonKey: APP_SETTINGS_SINGLETON_KEY },
      update: {},
      create: {
        singletonKey: APP_SETTINGS_SINGLETON_KEY,
        baseCurrency: USD_REFERENCE_CURRENCY,
        enabledCurrencies: DEFAULT_ENABLED_CURRENCIES,
        salesInvoiceTitle: DEFAULT_SALES_INVOICE_TITLE,
        purchaseInvoiceTitle: DEFAULT_PURCHASE_INVOICE_TITLE,
        invoiceAccentColor: DEFAULT_INVOICE_ACCENT_COLOR,
        invoiceShowLogo: true,
        invoiceShowAddress: true,
        invoiceShowContact: true,
        salesInvoicePrefix: DEFAULT_SALES_INVOICE_PREFIX,
        purchaseInvoicePrefix: DEFAULT_PURCHASE_INVOICE_PREFIX,
        invoiceNumberPadding: DEFAULT_INVOICE_NUMBER_PADDING,
        lowStockAlertThreshold: DEFAULT_LOW_STOCK_ALERT_THRESHOLD,
        highStockAlertThreshold: DEFAULT_HIGH_STOCK_ALERT_THRESHOLD,
        stockReminderEnabled: true,
        stockReminderStartTime: DEFAULT_STOCK_REMINDER_START_TIME,
        stockReminderIntervalHours: DEFAULT_STOCK_REMINDER_INTERVAL_HOURS,
        stockReminderMaxPerDay: DEFAULT_STOCK_REMINDER_MAX_PER_DAY,
      },
    });
  }

  private toClientSettings(settings: AppSetting) {
    const {
      productsManagerPasswordHash,
      profitReportPasswordHash,
      ...publicSettings
    } = settings;
    const enabledCurrencies = this.getVisibleEnabledCurrencies(settings.enabledCurrencies);
    const requestedBaseCurrency = this.normalizeDisplayCurrency(settings.baseCurrency);
    const baseCurrency =
      requestedBaseCurrency && enabledCurrencies.includes(requestedBaseCurrency)
        ? requestedBaseCurrency
        : enabledCurrencies[0] ?? USD_REFERENCE_CURRENCY;
    const usesUsdAsReference = this.usesUsdReferenceStorage(settings);
    const productsManagerPasswordConfigured = Boolean(
      productsManagerPasswordHash?.trim() || this.getLegacyProductsManagerPassword(),
    );
    const profitReportPasswordConfigured = Boolean(
      profitReportPasswordHash?.trim() || this.getLegacyProfitReportPassword(),
    );

    return {
      ...publicSettings,
      logoUrl: settings.logoUrl ?? settings.logoDayUrl,
      logoDayUrl: settings.logoDayUrl ?? settings.logoUrl,
      logoNightUrl: settings.logoNightUrl,
      baseCurrency,
      enabledCurrencies,
      salesInvoiceTitle: this.normalizeRequiredText(
        settings.salesInvoiceTitle,
        DEFAULT_SALES_INVOICE_TITLE,
        DEFAULT_SALES_INVOICE_TITLE,
      ),
      purchaseInvoiceTitle: this.normalizeRequiredText(
        settings.purchaseInvoiceTitle,
        DEFAULT_PURCHASE_INVOICE_TITLE,
        DEFAULT_PURCHASE_INVOICE_TITLE,
      ),
      invoiceHeaderText: this.normalizeOptionalText(settings.invoiceHeaderText, null),
      invoiceTermsText: this.normalizeOptionalText(settings.invoiceTermsText, null),
      invoiceSignatureText: this.normalizeOptionalText(settings.invoiceSignatureText, null),
      invoiceAccentColor: this.normalizeInvoiceAccentColor(settings.invoiceAccentColor),
      salesInvoicePrefix: this.normalizeSequencePrefix(
        settings.salesInvoicePrefix,
        DEFAULT_SALES_INVOICE_PREFIX,
      ),
      purchaseInvoicePrefix: this.normalizeSequencePrefix(
        settings.purchaseInvoicePrefix,
        DEFAULT_PURCHASE_INVOICE_PREFIX,
      ),
      invoiceNumberPadding: this.normalizeInvoiceNumberPadding(settings.invoiceNumberPadding),
      lowStockAlertThreshold: this.normalizeLowStockAlertThreshold(settings.lowStockAlertThreshold),
      highStockAlertThreshold: this.normalizeHighStockAlertThreshold(
        settings.highStockAlertThreshold,
        this.normalizeLowStockAlertThreshold(settings.lowStockAlertThreshold),
      ),
      stockReminderEnabled: settings.stockReminderEnabled,
      stockReminderStartTime: this.normalizeReminderStartTime(settings.stockReminderStartTime),
      stockReminderIntervalHours: this.normalizeReminderIntervalHours(settings.stockReminderIntervalHours),
      stockReminderMaxPerDay: this.normalizeReminderMaxPerDay(settings.stockReminderMaxPerDay),
      moneyReferenceCurrency: USD_REFERENCE_CURRENCY,
      usesUsdAsReference,
      requiresMoneyMigration: !usesUsdAsReference,
      productsManagerPasswordConfigured,
      profitReportPasswordConfigured,
    };
  }

  private usesUsdReferenceStorage(settings: Pick<AppSetting, 'enabledCurrencies'>) {
    return this.parseEnabledCurrenciesValue(settings.enabledCurrencies).includes(USD_STORAGE_MARKER);
  }

  private getVisibleEnabledCurrencies(enabledCurrencies?: Prisma.JsonValue | string[] | null) {
    const normalized = this.parseEnabledCurrenciesValue(enabledCurrencies)
      .map((currency) => this.normalizeDisplayCurrency(currency))
      .filter((currency): currency is string => Boolean(currency));

    const unique = Array.from(new Set(normalized));
    return unique.length > 0 ? unique : DEFAULT_ENABLED_CURRENCIES;
  }

  private normalizeDisplayCurrency(currency?: string | null) {
    if (!currency) {
      return null;
    }

    const normalized = currency.toUpperCase().trim();
    return SUPPORTED_DISPLAY_CURRENCIES.has(normalized) ? normalized : null;
  }

  private normalizeInvoiceAccentColor(color?: string | null) {
    if (!color) {
      return DEFAULT_INVOICE_ACCENT_COLOR;
    }

    const normalized = color.trim();
    return /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(normalized)
      ? normalized.toUpperCase()
      : DEFAULT_INVOICE_ACCENT_COLOR;
  }

  private normalizeSequencePrefix(prefix: string | null | undefined, fallback: string) {
    const normalized = prefix?.trim().replace(/\s+/g, '') ?? '';
    if (!normalized) {
      return fallback;
    }

    return normalized.slice(0, 20);
  }

  private normalizeInvoiceNumberPadding(value: number | null | undefined) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return DEFAULT_INVOICE_NUMBER_PADDING;
    }

    const rounded = Math.round(numeric);
    return Math.min(8, Math.max(2, rounded));
  }

  private normalizeLowStockAlertThreshold(value: number | null | undefined) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return DEFAULT_LOW_STOCK_ALERT_THRESHOLD;
    }

    return Math.max(0, Math.round(numeric));
  }

  private normalizeHighStockAlertThreshold(
    value: number | null | undefined,
    lowThreshold: number,
  ) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return Math.max(lowThreshold + 1, DEFAULT_HIGH_STOCK_ALERT_THRESHOLD);
    }

    const rounded = Math.round(numeric);
    return Math.max(lowThreshold + 1, rounded);
  }

  private normalizeReminderStartTime(value: string | null | undefined) {
    const normalized = value?.trim() ?? '';
    if (/^([01]\d|2[0-3]):([0-5]\d)$/.test(normalized)) {
      return normalized;
    }

    return DEFAULT_STOCK_REMINDER_START_TIME;
  }

  private normalizeReminderIntervalHours(value: number | null | undefined) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return DEFAULT_STOCK_REMINDER_INTERVAL_HOURS;
    }

    return Math.min(24, Math.max(1, Math.round(numeric)));
  }

  private normalizeReminderMaxPerDay(value: number | null | undefined) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return DEFAULT_STOCK_REMINDER_MAX_PER_DAY;
    }

    return Math.min(24, Math.max(1, Math.round(numeric)));
  }

  private normalizeOptionalText(value: string | null | undefined, fallback: string | null) {
    const candidate = value ?? fallback;
    if (!candidate) {
      return null;
    }

    const normalized = candidate.trim();
    return normalized.length > 0 ? normalized : null;
  }

  private normalizeRequiredText(
    value: string | null | undefined,
    fallback: string | null | undefined,
    defaultValue: string,
  ) {
    const candidate = this.normalizeOptionalText(value, fallback ?? null);
    return candidate ?? defaultValue;
  }

  private buildUsdMigrationClause(column: MoneyColumn, usdToSypRate: number) {
    const identifier = Prisma.raw(this.quoteIdentifier(column.name));
    const converted = column.nullable
      ? Prisma.sql`CASE WHEN ${identifier} IS NULL THEN NULL ELSE ROUND(${identifier} / ${usdToSypRate}, ${column.scale}) END`
      : Prisma.sql`ROUND(${identifier} / ${usdToSypRate}, ${column.scale})`;

    return Prisma.sql`${identifier} = ${converted}`;
  }

  private parseEnabledCurrenciesValue(
    enabledCurrencies?: Prisma.JsonValue | string[] | null,
  ): string[] {
    if (Array.isArray(enabledCurrencies)) {
      return enabledCurrencies.flatMap((currency) =>
        typeof currency === 'string' ? [currency] : [],
      );
    }

    return [];
  }

  private quoteIdentifier(identifier: string) {
    if (!/^[a-zA-Z0-9_]+$/.test(identifier)) {
      throw new Error(`Unsafe SQL identifier: ${identifier}`);
    }

    return `\`${identifier}\``;
  }

  private normalizeProtectedScreenPassword(value?: string | null) {
    const normalized = value?.trim() ?? '';
    return normalized.length > 0 ? normalized : null;
  }

  private async assertCurrentUserPassword(actorUserId?: string, currentUserPassword?: string | null) {
    const normalizedPassword = currentUserPassword?.trim() ?? '';

    if (!actorUserId) {
      throw new BadRequestException('تعذر التحقق من المستخدم الحالي. أعد تسجيل الدخول ثم حاول مرة أخرى.');
    }

    if (!normalizedPassword) {
      throw new BadRequestException('أدخل كلمة سر المستخدم الحالي لتأكيد تعديل كلمات المرور المحمية.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: actorUserId },
      select: {
        id: true,
        passwordHash: true,
        deletedAt: true,
      },
    });

    if (!user || user.deletedAt) {
      throw new BadRequestException('تعذر التحقق من المستخدم الحالي. أعد تسجيل الدخول ثم حاول مرة أخرى.');
    }

    const isValidPassword = await this.passwordService.compare(normalizedPassword, user.passwordHash);
    if (!isValidPassword) {
      throw new BadRequestException('كلمة سر المستخدم الحالي غير صحيحة.');
    }
  }

  private getLegacyProductsManagerPassword() {
    return process.env.PRODUCT_MANAGER_PASSWORD?.trim() || process.env.PRODUCTS_MANAGER_PASSWORD?.trim() || '';
  }

  private getLegacyProfitReportPassword() {
    return process.env.PROFIT_REPORT_PASSWORD?.trim() || process.env.PROFITS_REPORT_PASSWORD?.trim() || '';
  }
}
