import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const APP_SETTINGS_SINGLETON_KEY = 'default';
const DEFAULT_SALES_INVOICE_PREFIX = 'SI-';
const DEFAULT_PURCHASE_INVOICE_PREFIX = 'PI-';
const DEFAULT_INVOICE_NUMBER_PADDING = 3;
const SALES_REP_ROLE_CODE = 'SALES_REP';

type SequenceFieldName = 'code' | 'documentNo';
type SequenceResourceKey =
  | 'roles'
  | 'permissions'
  | 'product-categories'
  | 'product-origins'
  | 'products'
  | 'suppliers'
  | 'customers'
  | 'storage-locations'
  | 'vehicles'
  | 'operators'
  | 'cash-holders'
  | 'payment-methods'
  | 'distribution-trips'
  | 'purchase-invoices'
  | 'supplier-payment-vouchers'
  | 'stock-transfer-vouchers'
  | 'sales-invoices'
  | 'receipt-vouchers'
  | 'expense-vouchers'
  | 'sales-return-vouchers'
  | 'stock-adjustment-vouchers'
  | 'inventory-count-documents'
  | 'vehicle-settlements'
  | 'opening-balance-documents';

const SALES_REP_V1_DRAFT_DOCUMENT_RESOURCES = new Set<SequenceResourceKey>([
  'sales-invoices',
  'receipt-vouchers',
]);

export type SequenceAccessContext = {
  roles?: string[];
  operatorId?: string | null;
};

type DocumentSequenceSettings = {
  salesInvoicePrefix: string;
  purchaseInvoicePrefix: string;
  invoiceNumberPadding: number;
};

@Injectable()
export class SequencesService {
  constructor(private readonly prisma: PrismaService) {}

  async getNextValue(
    resourceKey: string,
    fieldName: string,
    currentValue?: string,
    access?: SequenceAccessContext,
  ) {
    if (!this.isValidFieldName(fieldName)) {
      throw new BadRequestException('Unsupported sequence field.');
    }

    if (!this.isValidResourceKey(resourceKey)) {
      throw new BadRequestException('Unsupported sequence resource.');
    }

    this.assertSalesRepCanRequestSequence(resourceKey, fieldName, access);

    const sequenceSettings =
      fieldName === 'documentNo' ? await this.loadDocumentSequenceSettings() : null;
    const values = await this.loadExistingValues(resourceKey, fieldName);
    const nextValue = this.buildNextSequenceValue(
      values,
      currentValue,
      resourceKey,
      fieldName,
      sequenceSettings,
    );

    return { resourceKey, fieldName, nextValue };
  }

  private async loadExistingValues(resourceKey: SequenceResourceKey, fieldName: SequenceFieldName) {
    switch (resourceKey) {
      case 'roles':
        return this.extractValues(await this.prisma.role.findMany({ where: { deletedAt: null }, select: { code: true } }), fieldName);
      case 'permissions':
        return this.extractValues(await this.prisma.permission.findMany({ where: { deletedAt: null }, select: { code: true } }), fieldName);
      case 'product-categories':
        return this.extractValues(await this.prisma.productCategory.findMany({ where: { deletedAt: null }, select: { code: true } }), fieldName);
      case 'product-origins':
        return this.extractValues(await this.prisma.productOrigin.findMany({ where: { deletedAt: null }, select: { code: true } }), fieldName);
      case 'products':
        return this.extractValues(
          await this.prisma.product.findMany({ where: { deletedAt: null }, select: { code: true } }),
          fieldName,
        );
      case 'suppliers':
        return this.extractValues(await this.prisma.supplier.findMany({ where: { deletedAt: null }, select: { code: true } }), fieldName);
      case 'customers':
        return this.extractValues(await this.prisma.customer.findMany({ where: { deletedAt: null }, select: { code: true } }), fieldName);
      case 'storage-locations':
        return this.extractValues(await this.prisma.storageLocation.findMany({ where: { deletedAt: null }, select: { code: true } }), fieldName);
      case 'vehicles':
        return this.extractValues(await this.prisma.vehicle.findMany({ where: { deletedAt: null }, select: { code: true } }), fieldName);
      case 'operators':
        return this.extractValues(await this.prisma.operator.findMany({ where: { deletedAt: null }, select: { code: true } }), fieldName);
      case 'cash-holders':
        return this.extractValues(await this.prisma.cashHolder.findMany({ where: { deletedAt: null }, select: { code: true } }), fieldName);
      case 'payment-methods':
        return this.extractValues(await this.prisma.paymentMethod.findMany({ where: { deletedAt: null }, select: { code: true } }), fieldName);
      case 'distribution-trips':
        return this.extractValues(
          await this.prisma.distributionTrip.findMany({ where: { deletedAt: null }, select: { documentNo: true } }),
          fieldName,
        );
      case 'purchase-invoices':
        return this.extractValues(
          await this.prisma.purchaseInvoice.findMany({ where: { deletedAt: null }, select: { documentNo: true } }),
          fieldName,
        );
      case 'supplier-payment-vouchers':
        return this.extractValues(
          await this.prisma.supplierPaymentVoucher.findMany({ where: { deletedAt: null }, select: { documentNo: true } }),
          fieldName,
        );
      case 'stock-transfer-vouchers':
        return this.extractValues(
          await this.prisma.stockTransferVoucher.findMany({ where: { deletedAt: null }, select: { documentNo: true } }),
          fieldName,
        );
      case 'sales-invoices':
        return this.extractValues(
          await this.prisma.salesInvoice.findMany({ where: { deletedAt: null }, select: { documentNo: true } }),
          fieldName,
        );
      case 'receipt-vouchers':
        return this.extractValues(
          await this.prisma.receiptVoucher.findMany({ where: { deletedAt: null }, select: { documentNo: true } }),
          fieldName,
        );
      case 'expense-vouchers':
        return this.extractValues(
          await this.prisma.expenseVoucher.findMany({ where: { deletedAt: null }, select: { documentNo: true } }),
          fieldName,
        );
      case 'sales-return-vouchers':
        return this.extractValues(
          await this.prisma.salesReturnVoucher.findMany({ where: { deletedAt: null }, select: { documentNo: true } }),
          fieldName,
        );
      case 'stock-adjustment-vouchers':
        return this.extractValues(
          await this.prisma.stockAdjustmentVoucher.findMany({ where: { deletedAt: null }, select: { documentNo: true } }),
          fieldName,
        );
      case 'inventory-count-documents':
        return this.extractValues(
          await this.prisma.inventoryCountDocument.findMany({ where: { deletedAt: null }, select: { documentNo: true } }),
          fieldName,
        );
      case 'vehicle-settlements':
        return this.extractValues(
          await this.prisma.vehicleSettlement.findMany({ where: { deletedAt: null }, select: { documentNo: true } }),
          fieldName,
        );
      case 'opening-balance-documents':
        return this.extractValues(
          await this.prisma.openingBalanceDocument.findMany({ where: { deletedAt: null }, select: { documentNo: true } }),
          fieldName,
        );
      default:
        return [];
    }
  }

  private extractValues<T extends Record<string, string | null>>(rows: T[], fieldName: SequenceFieldName) {
    return rows
      .map((row) => row[fieldName])
      .filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
  }

  private buildNextSequenceValue(
    existingValues: string[],
    currentValue: string | undefined,
    resourceKey: SequenceResourceKey,
    fieldName: SequenceFieldName,
    sequenceSettings?: DocumentSequenceSettings | null,
  ) {
    const seed =
      currentValue?.trim() || this.getDefaultSequenceSeed(resourceKey, fieldName, sequenceSettings);
    const parsedSeed = this.parseSequence(seed);

    if (!parsedSeed) {
      return `${seed}001`;
    }

    const maxNumber = existingValues.reduce((max, value) => {
      const parsed = this.parseSequence(value);
      if (!parsed || parsed.prefix !== parsedSeed.prefix) {
        return max;
      }

      return Math.max(max, parsed.number);
    }, 0);

    const nextNumber = String(maxNumber + 1).padStart(parsedSeed.width, '0');
    return `${parsedSeed.prefix}${nextNumber}`;
  }

  private async loadDocumentSequenceSettings(): Promise<DocumentSequenceSettings> {
    const settings = await this.prisma.appSetting.findUnique({
      where: { singletonKey: APP_SETTINGS_SINGLETON_KEY },
      select: {
        salesInvoicePrefix: true,
        purchaseInvoicePrefix: true,
        invoiceNumberPadding: true,
      },
    });

    return {
      salesInvoicePrefix: settings?.salesInvoicePrefix ?? DEFAULT_SALES_INVOICE_PREFIX,
      purchaseInvoicePrefix: settings?.purchaseInvoicePrefix ?? DEFAULT_PURCHASE_INVOICE_PREFIX,
      invoiceNumberPadding: settings?.invoiceNumberPadding ?? DEFAULT_INVOICE_NUMBER_PADDING,
    };
  }

  private parseSequence(value: string) {
    const match = value.match(/^(.*?)(\d+)$/);
    if (!match) {
      return null;
    }

    return {
      prefix: match[1],
      number: Number(match[2]),
      width: match[2].length,
    };
  }

  private getDefaultSequenceSeed(
    resourceKey: SequenceResourceKey,
    fieldName: SequenceFieldName,
    sequenceSettings?: DocumentSequenceSettings | null,
  ) {
    if (fieldName === 'documentNo') {
      const salesInvoiceSeed = this.buildInvoiceSeed(
        sequenceSettings?.salesInvoicePrefix,
        sequenceSettings?.invoiceNumberPadding,
        'SI-001',
      );
      const purchaseInvoiceSeed = this.buildInvoiceSeed(
        sequenceSettings?.purchaseInvoicePrefix,
        sequenceSettings?.invoiceNumberPadding,
        'PI-001',
      );

      const documentSeeds: Record<SequenceResourceKey, string> = {
        'distribution-trips': 'TRIP-001',
        'purchase-invoices': purchaseInvoiceSeed,
        'supplier-payment-vouchers': 'SPV-001',
        'stock-transfer-vouchers': 'TRF-001',
        'sales-invoices': salesInvoiceSeed,
        'receipt-vouchers': 'RCPT-001',
        'expense-vouchers': 'EXP-001',
        'sales-return-vouchers': 'SR-001',
        'stock-adjustment-vouchers': 'ADJ-001',
        'inventory-count-documents': 'IC-001',
        'vehicle-settlements': 'SET-001',
        'opening-balance-documents': 'OB-001',
        roles: 'DOC-001',
        permissions: 'DOC-001',
        'product-categories': 'DOC-001',
        'product-origins': 'DOC-001',
        products: 'DOC-001',
        suppliers: 'DOC-001',
        customers: 'DOC-001',
        'storage-locations': 'DOC-001',
        vehicles: 'DOC-001',
        operators: 'DOC-001',
        'cash-holders': 'DOC-001',
        'payment-methods': 'DOC-001',
      };

      return documentSeeds[resourceKey];
    }

    const codeSeeds: Record<SequenceResourceKey, string> = {
      roles: 'ROLE-001',
      permissions: 'PERM-001',
      'product-categories': 'CAT-001',
      'product-origins': 'ORG-001',
      products: 'PRD-001',
      suppliers: 'SUP-001',
      customers: 'CUS-001',
      'storage-locations': 'LOC-001',
      vehicles: 'VEH-001',
      operators: 'OPR-001',
      'cash-holders': 'CASH-001',
      'payment-methods': 'PM-001',
      'distribution-trips': 'CODE-001',
      'purchase-invoices': 'CODE-001',
      'supplier-payment-vouchers': 'CODE-001',
      'stock-transfer-vouchers': 'CODE-001',
      'sales-invoices': 'CODE-001',
      'receipt-vouchers': 'CODE-001',
      'expense-vouchers': 'CODE-001',
      'sales-return-vouchers': 'CODE-001',
      'stock-adjustment-vouchers': 'CODE-001',
      'inventory-count-documents': 'CODE-001',
      'vehicle-settlements': 'CODE-001',
      'opening-balance-documents': 'CODE-001',
    };

    return codeSeeds[resourceKey];
  }

  private buildInvoiceSeed(prefix: string | undefined, padding: number | undefined, fallbackSeed: string) {
    const parsedFallbackSeed = this.parseSequence(fallbackSeed);
    const fallbackPrefix = parsedFallbackSeed?.prefix ?? fallbackSeed;
    const fallbackPadding = parsedFallbackSeed?.width ?? DEFAULT_INVOICE_NUMBER_PADDING;
    const safePrefix = prefix?.trim().replace(/\s+/g, '') || fallbackPrefix;
    const safePadding = this.normalizePadding(padding, fallbackPadding);

    return `${safePrefix}${String(1).padStart(safePadding, '0')}`;
  }

  private normalizePadding(value: number | undefined, fallback: number) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return Math.min(8, Math.max(2, fallback));
    }

    return Math.min(8, Math.max(2, Math.round(numeric)));
  }

  private assertSalesRepCanRequestSequence(
    resourceKey: SequenceResourceKey,
    fieldName: SequenceFieldName,
    access?: SequenceAccessContext,
  ) {
    if (!this.isSalesRep(access)) {
      return;
    }

    if (!access?.operatorId?.trim()) {
      throw new BadRequestException('Sales Rep operator link is required to request draft document numbers.');
    }

    if (fieldName !== 'documentNo' || !SALES_REP_V1_DRAFT_DOCUMENT_RESOURCES.has(resourceKey)) {
      throw new BadRequestException(
        'Sales Rep V1 can only request draft document numbers for sales invoices and receipt vouchers.',
      );
    }
  }

  private isSalesRep(access?: SequenceAccessContext) {
    const roles = access?.roles?.map((role) => role.trim().toUpperCase()).filter(Boolean) ?? [];
    return roles.length === 1 && roles[0] === SALES_REP_ROLE_CODE;
  }

  private isValidFieldName(fieldName: string): fieldName is SequenceFieldName {
    return fieldName === 'code' || fieldName === 'documentNo';
  }

  private isValidResourceKey(resourceKey: string): resourceKey is SequenceResourceKey {
    return [
      'roles',
      'permissions',
      'product-categories',
      'product-origins',
      'products',
      'suppliers',
      'customers',
      'storage-locations',
      'vehicles',
      'operators',
      'cash-holders',
      'payment-methods',
      'distribution-trips',
      'purchase-invoices',
      'supplier-payment-vouchers',
      'stock-transfer-vouchers',
      'sales-invoices',
      'receipt-vouchers',
      'expense-vouchers',
      'sales-return-vouchers',
      'stock-adjustment-vouchers',
      'inventory-count-documents',
      'vehicle-settlements',
      'opening-balance-documents',
    ].includes(resourceKey);
  }
}
