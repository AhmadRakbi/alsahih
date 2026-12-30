import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { unlink } from 'fs/promises';
import { isAbsolute, relative, resolve } from 'path';
import { resolveConfiguredRuntimePath } from '../common/utils/runtime-paths.util';
import { PrismaService } from '../prisma/prisma.service';
import { SystemResetMode } from './system-reset.dto';

@Injectable()
export class SystemResetService {
  private static readonly REQUIRED_CONFIRMATION = 'RESET';

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async reset(mode: SystemResetMode, confirmationText: string) {
    if (!this.configService.get<boolean>('allowSystemReset')) {
      throw new ForbiddenException('System reset is disabled in this environment.');
    }

    if (confirmationText.trim().toUpperCase() !== SystemResetService.REQUIRED_CONFIRMATION) {
      throw new BadRequestException('Invalid confirmation text.');
    }

    const attachmentStorageKeys = await this.prisma.documentAttachment.findMany({
      select: {
        storageKey: true,
        filePath: true,
      },
    });

    const result = await this.prisma.$transaction(async (tx) => {
      const deleted = await this.resetTransactions(tx);

      if (mode === SystemResetMode.FULL_DEMO_RESET) {
        const masterDeleted = await this.resetDemoMasterData(tx);
        return {
          ok: true,
          mode,
          deleted,
          masterDeleted,
        };
      }

      return {
        ok: true,
        mode,
        deleted,
      };
    });

    const attachmentFiles = await this.deleteAttachmentFiles(
      attachmentStorageKeys.map((attachment) => attachment.storageKey || attachment.filePath),
    );

    return {
      ...result,
      attachmentFiles,
    };
  }

  private async resetTransactions(tx: Prisma.TransactionClient) {
    const deleted = {
      receiptAllocations: await tx.receiptAllocation.deleteMany(),
      supplierPaymentAllocations: await tx.supplierPaymentAllocation.deleteMany(),
      salesReturnLines: await tx.salesReturnLine.deleteMany(),
      salesInvoiceLines: await tx.salesInvoiceLine.deleteMany(),
      expenseVouchers: await tx.expenseVoucher.deleteMany(),
      stockTransferLines: await tx.stockTransferLine.deleteMany(),
      purchaseInvoiceLines: await tx.purchaseInvoiceLine.deleteMany(),
      stockAdjustmentLines: await tx.stockAdjustmentLine.deleteMany(),
      inventoryCountLines: await tx.inventoryCountLine.deleteMany(),
      openingBalanceLines: await tx.openingBalanceLine.deleteMany(),
      vehicleCustodyLedgerEntries: await tx.vehicleCustodyLedgerEntry.deleteMany(),
      cashLedgerEntries: await tx.cashLedgerEntry.deleteMany(),
      supplierLedgerEntries: await tx.supplierLedgerEntry.deleteMany(),
      customerLedgerEntries: await tx.customerLedgerEntry.deleteMany(),
      stockLedgerEntries: await tx.stockLedgerEntry.deleteMany(),
      vehicleCustodyBalances: await tx.vehicleCustodyBalance.deleteMany(),
      cashBalances: await tx.cashBalance.deleteMany(),
      supplierBalances: await tx.supplierBalance.deleteMany(),
      customerBalances: await tx.customerBalance.deleteMany(),
      inventoryBalances: await tx.inventoryBalance.deleteMany(),
      salesReturnVouchers: await tx.salesReturnVoucher.deleteMany(),
      receiptVouchers: await tx.receiptVoucher.deleteMany(),
      salesInvoices: await tx.salesInvoice.deleteMany(),
      stockTransferVouchers: await tx.stockTransferVoucher.deleteMany(),
      supplierPaymentVouchers: await tx.supplierPaymentVoucher.deleteMany(),
      purchaseInvoices: await tx.purchaseInvoice.deleteMany(),
      stockAdjustmentVouchers: await tx.stockAdjustmentVoucher.deleteMany(),
      inventoryCountDocuments: await tx.inventoryCountDocument.deleteMany(),
      vehicleSettlements: await tx.vehicleSettlement.deleteMany(),
      openingBalanceDocuments: await tx.openingBalanceDocument.deleteMany(),
      distributionTrips: await tx.distributionTrip.deleteMany(),
      documentAttachments: await tx.documentAttachment.deleteMany(),
      approvalActions: await tx.approvalAction.deleteMany(),
      auditLogs: await tx.auditLog.deleteMany(),
    };

    return mapDeleteManySummary(deleted);
  }

  private async resetDemoMasterData(tx: Prisma.TransactionClient) {
    await tx.user.updateMany({
      where: {
        operatorId: {
          not: null,
        },
      },
      data: {
        operatorId: null,
      },
    });

    const deleted = {
      vehicles: await tx.vehicle.deleteMany(),
      cashHolders: await tx.cashHolder.deleteMany(),
      operators: await tx.operator.deleteMany(),
      customers: await tx.customer.deleteMany(),
      suppliers: await tx.supplier.deleteMany(),
      products: await tx.product.deleteMany(),
      productCategories: await tx.productCategory.deleteMany(),
      storageLocations: await tx.storageLocation.deleteMany(),
      routeAreas: await tx.routeArea.deleteMany(),
      reasonCodes: await tx.reasonCode.deleteMany(),
      documentTypes: await tx.documentType.deleteMany(),
      paymentMethods: await tx.paymentMethod.deleteMany(),
      units: await tx.unit.deleteMany(),
    };

    return mapDeleteManySummary(deleted);
  }

  private async deleteAttachmentFiles(storageKeys: string[]) {
    let removed = 0;
    let alreadyMissing = 0;
    let skippedUnsafe = 0;

    for (const storageKey of storageKeys) {
      const resolvedPath = this.resolveAttachmentPath(storageKey);
      if (!resolvedPath) {
        skippedUnsafe += 1;
        continue;
      }

      try {
        await unlink(resolvedPath);
        removed += 1;
      } catch {
        alreadyMissing += 1;
      }
    }

    return {
      scanned: storageKeys.length,
      removed,
      alreadyMissing,
      skippedUnsafe,
    };
  }

  private resolveAttachmentPath(storageKey: string) {
    const normalizedKey = storageKey.replace(/\\/g, '/').replace(/^\/+/, '').trim();
    if (!normalizedKey || normalizedKey.includes('..')) {
      return null;
    }

    const configured = process.env.ATTACHMENTS_STORAGE_DIR?.trim();
    const storageRoot = resolveConfiguredRuntimePath(configured, 'private_uploads', 'document_attachments');
    const resolvedPath = resolve(storageRoot, normalizedKey);
    const normalizedRoot = resolve(storageRoot);
    const relativeToRoot = relative(normalizedRoot, resolvedPath);

    if (relativeToRoot.startsWith('..') || isAbsolute(relativeToRoot)) {
      return null;
    }

    return resolvedPath;
  }
}

function mapDeleteManySummary(
  result: Record<string, { count: number }>,
): Record<string, number> {
  return Object.fromEntries(
    Object.entries(result).map(([key, value]) => [key, value.count]),
  );
}
