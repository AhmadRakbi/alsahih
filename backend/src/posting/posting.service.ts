import { BadRequestException, Injectable } from '@nestjs/common';
import {
  AdjustmentDirection,
  CashMovementType,
  CounterpartyType,
  CustomerLedgerEntryType,
  CustodyDimension,
  DocumentStatus,
  LedgerEntrySide,
  LedgerEntryStatus,
  OpeningBalanceTargetType,
  PaymentStatus,
  StockMovementType,
  SupplierLedgerEntryType,
  VehicleCustodyMovementType,
} from '@prisma/client';
import type { PrismaService as AppPrismaService } from '../prisma/prisma.service';

type Tx = Omit<AppPrismaService, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

@Injectable()
export class PostingService {
  async assertSufficientStock(
    tx: Tx,
    storageLocationId: string,
    lines: Array<{ productId: string; qty: string | number | any }>,
  ) {
    const requiredQtyByProduct = new Map<string, number>();
    for (const line of lines) {
      const productId = line.productId;
      const qty = Number(line.qty);
      if (!productId || !Number.isFinite(qty) || qty <= 0) {
        continue;
      }

      requiredQtyByProduct.set(productId, (requiredQtyByProduct.get(productId) ?? 0) + qty);
    }

    const productIds = Array.from(requiredQtyByProduct.keys());
    if (productIds.length === 0) {
      return;
    }

    const [balances, products, location] = await Promise.all([
      tx.inventoryBalance.findMany({
        where: {
          storageLocationId,
          productId: { in: productIds },
        },
      }),
      tx.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, name: true, code: true },
      }),
      tx.storageLocation.findUnique({
        where: { id: storageLocationId },
        select: { id: true, name: true, code: true, locationType: true },
      }),
    ]);

    const onHandByProduct = new Map(balances.map((item) => [item.productId, Number(item.qtyOnHand ?? 0)]));
    const productLabelMap = new Map(
      products.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );
    const locationLabel = [location?.name, location?.code].filter(Boolean).join(' - ') || storageLocationId;

    for (const [productId, requiredQty] of requiredQtyByProduct.entries()) {
      const onHand = onHandByProduct.get(productId) ?? 0;
      if (onHand < requiredQty) {
        const productLabel = productLabelMap.get(productId) ?? productId;
        const warehouseHint = await this.getWarehouseAvailabilityHint(tx, productId, storageLocationId);
        const transferGuidance = warehouseHint
          ? ` | ملاحظة: يوجد بالمستودعات ${warehouseHint}. قم بعمل تحويل مخزني إلى هذا الموقع قبل اعتماد الفاتورة.`
          : '';
        throw new BadRequestException(
          `مخزون غير كافٍ لاعتماد الفاتورة. المادة: ${productLabel} | الموقع: ${locationLabel} | المتاح: ${onHand} | المطلوب: ${requiredQty}${transferGuidance}`,
        );
      }
    }
  }

  async updateInventoryBalance(
    tx: Tx,
    productId: string,
    storageLocationId: string,
    deltaQty: number,
  ) {
    const existing = await tx.inventoryBalance.findUnique({
      where: {
        productId_storageLocationId: {
          productId,
          storageLocationId,
        },
      },
    });

    const nextQty = Number(existing?.qtyOnHand ?? 0) + deltaQty;
    if (nextQty < 0) {
      const [product, location] = await Promise.all([
        tx.product.findUnique({ where: { id: productId }, select: { name: true, code: true } }),
        tx.storageLocation.findUnique({ where: { id: storageLocationId }, select: { name: true, code: true } }),
      ]);
      const productLabel = [product?.name, product?.code].filter(Boolean).join(' - ') || productId;
      const locationLabel = [location?.name, location?.code].filter(Boolean).join(' - ') || storageLocationId;
      throw new BadRequestException(
        `لا يمكن إكمال العملية لأن الرصيد سيصبح سالباً. المادة: ${productLabel} | الموقع: ${locationLabel}`,
      );
    }

    return tx.inventoryBalance.upsert({
      where: {
        productId_storageLocationId: {
          productId,
          storageLocationId,
        },
      },
      create: {
        productId,
        storageLocationId,
        qtyOnHand: nextQty,
      },
      update: {
        qtyOnHand: nextQty,
        lastPostedAt: new Date(),
      },
    });
  }

  async updateCustomerBalance(tx: Tx, customerId: string, deltaAmount: number) {
    const existing = await tx.customerBalance.findUnique({ where: { customerId } });
    const nextAmount = Number(existing?.outstandingAmount ?? 0) + deltaAmount;

    return tx.customerBalance.upsert({
      where: { customerId },
      create: {
        customerId,
        outstandingAmount: nextAmount,
      },
      update: {
        outstandingAmount: nextAmount,
        lastPostedAt: new Date(),
      },
    });
  }

  async updateSupplierBalance(tx: Tx, supplierId: string, deltaAmount: number) {
    const existing = await tx.supplierBalance.findUnique({ where: { supplierId } });
    const nextAmount = Number(existing?.outstandingAmount ?? 0) + deltaAmount;

    return tx.supplierBalance.upsert({
      where: { supplierId },
      create: {
        supplierId,
        outstandingAmount: nextAmount,
      },
      update: {
        outstandingAmount: nextAmount,
        lastPostedAt: new Date(),
      },
    });
  }

  async updateCashBalance(tx: Tx, cashHolderId: string, deltaAmount: number) {
    const existing = await tx.cashBalance.findUnique({ where: { cashHolderId } });
    const nextAmount = Number(existing?.currentAmount ?? 0) + deltaAmount;
    if (nextAmount < 0) {
      throw new BadRequestException(`Negative cash balance is not allowed for holder ${cashHolderId}.`);
    }

    return tx.cashBalance.upsert({
      where: { cashHolderId },
      create: {
        cashHolderId,
        currentAmount: nextAmount,
      },
      update: {
        currentAmount: nextAmount,
        lastPostedAt: new Date(),
      },
    });
  }

  async updateVehicleCustodyBalance(
    tx: Tx,
    input: {
      distributionTripId: string;
      vehicleId: string;
      custodyDimension: CustodyDimension;
      productId?: string | null;
      qtyDelta?: number;
      amountDelta?: number;
    },
  ) {
    const existing = await tx.vehicleCustodyBalance.findFirst({
      where: {
        distributionTripId: input.distributionTripId,
        vehicleId: input.vehicleId,
        custodyDimension: input.custodyDimension,
        productId: input.productId ?? null,
      },
    });

    const qtyBalance = Number(existing?.qtyBalance ?? 0) + Number(input.qtyDelta ?? 0);
    const amountBalance = Number(existing?.amountBalance ?? 0) + Number(input.amountDelta ?? 0);

    if (qtyBalance < 0 || amountBalance < 0) {
      throw new BadRequestException('Vehicle custody balance cannot become negative.');
    }

    if (existing) {
      return tx.vehicleCustodyBalance.update({
        where: { id: existing.id },
        data: {
          qtyBalance: input.custodyDimension === CustodyDimension.STOCK ? qtyBalance : null,
          amountBalance: input.custodyDimension === CustodyDimension.CASH ? amountBalance : null,
          lastPostedAt: new Date(),
        },
      });
    }

    return tx.vehicleCustodyBalance.create({
      data: {
        distributionTripId: input.distributionTripId,
        vehicleId: input.vehicleId,
        custodyDimension: input.custodyDimension,
        productId: input.productId ?? null,
        qtyBalance: input.custodyDimension === CustodyDimension.STOCK ? qtyBalance : null,
        amountBalance: input.custodyDimension === CustodyDimension.CASH ? amountBalance : null,
      },
    });
  }

  async markEntriesReversed(tx: Tx, sourceDocumentType: string, sourceDocumentId: string) {
    await Promise.all([
      tx.stockLedgerEntry.updateMany({
        where: { sourceDocumentType, sourceDocumentId },
        data: { entryStatus: LedgerEntryStatus.REVERSED },
      }),
      tx.customerLedgerEntry.updateMany({
        where: { sourceDocumentType, sourceDocumentId },
        data: { entryStatus: LedgerEntryStatus.REVERSED },
      }),
      tx.supplierLedgerEntry.updateMany({
        where: { sourceDocumentType, sourceDocumentId },
        data: { entryStatus: LedgerEntryStatus.REVERSED },
      }),
      tx.cashLedgerEntry.updateMany({
        where: { sourceDocumentType, sourceDocumentId },
        data: { entryStatus: LedgerEntryStatus.REVERSED },
      }),
      tx.vehicleCustodyLedgerEntry.updateMany({
        where: { sourceDocumentType, sourceDocumentId },
        data: { entryStatus: LedgerEntryStatus.REVERSED },
      }),
    ]);
  }

  async recomputePurchaseInvoicePayment(tx: Tx, purchaseInvoiceId: string) {
    const invoice = await tx.purchaseInvoice.findUnique({ where: { id: purchaseInvoiceId } });
    if (!invoice) return;

    const allocations = await tx.supplierPaymentAllocation.findMany({
      where: { purchaseInvoiceId },
    });
    const voucherIds = allocations.map((item) => item.supplierPaymentVoucherId);
    const approvedVouchers = voucherIds.length
      ? await tx.supplierPaymentVoucher.findMany({
          where: {
            id: { in: voucherIds },
            status: DocumentStatus.APPROVED,
          },
          select: { id: true },
        })
      : [];
    const approvedVoucherIdSet = new Set(approvedVouchers.map((item) => item.id));
    const settledAmount = allocations
      .filter((item) => approvedVoucherIdSet.has(item.supplierPaymentVoucherId))
      .reduce((sum, item) => sum + Number(item.allocatedAmount), 0);
    const outstandingAmount = Number(invoice.totalAmount) - settledAmount;

    await tx.purchaseInvoice.update({
      where: { id: purchaseInvoiceId },
      data: {
        settledAmount,
        outstandingAmount,
        paymentStatus:
          outstandingAmount <= 0
            ? PaymentStatus.PAID
            : settledAmount > 0
              ? PaymentStatus.PARTIAL
              : PaymentStatus.UNPAID,
      },
    });
  }

  async recomputeSalesInvoicePayment(tx: Tx, salesInvoiceId: string) {
    const invoice = await tx.salesInvoice.findUnique({ where: { id: salesInvoiceId } });
    if (!invoice) return;

    const receipts = await tx.receiptAllocation.findMany({
      where: { salesInvoiceId },
    });
    const receiptIds = receipts.map((item) => item.receiptVoucherId);
    const approvedReceipts = receiptIds.length
      ? await tx.receiptVoucher.findMany({
          where: {
            id: { in: receiptIds },
            status: DocumentStatus.APPROVED,
          },
          select: { id: true },
        })
      : [];
    const approvedReceiptIdSet = new Set(approvedReceipts.map((item) => item.id));
    const settledByReceipts = receipts
      .filter((item) => approvedReceiptIdSet.has(item.receiptVoucherId))
      .reduce(
        (sum, item) => sum + Number(item.allocatedAmount),
        0,
      );
    const approvedReturns = await tx.salesReturnVoucher.findMany({
      where: {
        sourceSalesInvoiceId: salesInvoiceId,
        status: DocumentStatus.APPROVED,
      },
      select: {
        totalAmount: true,
        cashRefundAmount: true,
      },
    });
    const returnAmount = approvedReturns.reduce(
      (sum, item) => sum + Number(item.totalAmount),
      0,
    );
    const refundedCashAmount = approvedReturns.reduce(
      (sum, item) => sum + Number(item.cashRefundAmount ?? 0),
      0,
    );
    const effectiveInvoiceTotal = Math.max(Number(invoice.totalAmount) - returnAmount, 0);
    const effectiveSettledAmount = Math.max(Number(invoice.cashAmount) + settledByReceipts - refundedCashAmount, 0);
    const settledAmount = Math.min(effectiveSettledAmount, effectiveInvoiceTotal);
    const outstandingAmount = Math.max(effectiveInvoiceTotal - settledAmount, 0);

    await tx.salesInvoice.update({
      where: { id: salesInvoiceId },
      data: {
        settledAmount,
        outstandingAmount,
        paymentStatus:
          outstandingAmount <= 0
            ? PaymentStatus.PAID
            : settledAmount > 0
              ? PaymentStatus.PARTIAL
              : PaymentStatus.UNPAID,
      },
    });
  }

  async postOpeningBalance(tx: Tx, document: any, lines: any[], reverse = false) {
    const factor = reverse ? -1 : 1;

    for (const line of lines) {
      if (line.targetType === OpeningBalanceTargetType.INVENTORY && line.productId && line.storageLocationId) {
        const signedQty = Number(line.signedQty ?? 0) * factor;
        await tx.stockLedgerEntry.create({
          data: {
            postingDate: document.postingDate,
            sourceDocumentType: 'OpeningBalanceDocument',
            sourceDocumentId: document.id,
            sourceLineId: line.id,
            productId: line.productId,
            storageLocationId: line.storageLocationId,
            movementType: signedQty >= 0 ? StockMovementType.OPENING : StockMovementType.ADJUSTMENT_OUT,
            qtyIn: signedQty >= 0 ? signedQty : 0,
            qtyOut: signedQty < 0 ? Math.abs(signedQty) : 0,
            signedQty,
          },
        });
        await this.updateInventoryBalance(tx, line.productId, line.storageLocationId, signedQty);
      }

      if (line.targetType === OpeningBalanceTargetType.CUSTOMER && line.customerId) {
        const amount = Number(line.signedAmount ?? 0) * factor;
        await tx.customerLedgerEntry.create({
          data: {
            postingDate: document.postingDate,
            sourceDocumentType: 'OpeningBalanceDocument',
            sourceDocumentId: document.id,
            sourceLineId: line.id,
            customerId: line.customerId,
            entryType: CustomerLedgerEntryType.OPENING,
            entrySide: amount >= 0 ? LedgerEntrySide.DEBIT : LedgerEntrySide.CREDIT,
            amount: Math.abs(amount),
            currencyCode: 'USD',
          },
        });
        await this.updateCustomerBalance(tx, line.customerId, amount);
      }

      if (line.targetType === OpeningBalanceTargetType.SUPPLIER && line.supplierId) {
        const amount = Number(line.signedAmount ?? 0) * factor;
        await tx.supplierLedgerEntry.create({
          data: {
            postingDate: document.postingDate,
            sourceDocumentType: 'OpeningBalanceDocument',
            sourceDocumentId: document.id,
            sourceLineId: line.id,
            supplierId: line.supplierId,
            entryType: SupplierLedgerEntryType.OPENING,
            entrySide: amount >= 0 ? LedgerEntrySide.DEBIT : LedgerEntrySide.CREDIT,
            amount: Math.abs(amount),
            currencyCode: 'USD',
          },
        });
        await this.updateSupplierBalance(tx, line.supplierId, amount);
      }

      if (line.targetType === OpeningBalanceTargetType.CASH && line.cashHolderId) {
        const amount = Number(line.signedAmount ?? 0) * factor;
        await tx.cashLedgerEntry.create({
          data: {
            postingDate: document.postingDate,
            sourceDocumentType: 'OpeningBalanceDocument',
            sourceDocumentId: document.id,
            sourceLineId: line.id,
            cashHolderId: line.cashHolderId,
            counterpartyType: CounterpartyType.INTERNAL,
            movementType: amount >= 0 ? CashMovementType.IN : CashMovementType.OUT,
            amount: Math.abs(amount),
            signedAmount: amount,
          },
        });
        await this.updateCashBalance(tx, line.cashHolderId, amount);
      }

      if (
        line.targetType === OpeningBalanceTargetType.VEHICLE_CUSTODY &&
        line.vehicleId &&
        line.custodyDimension
      ) {
        const qty = Number(line.signedQty ?? 0) * factor;
        const amount = Number(line.signedAmount ?? 0) * factor;
        await tx.vehicleCustodyLedgerEntry.create({
          data: {
            postingDate: document.postingDate,
            sourceDocumentType: 'OpeningBalanceDocument',
            sourceDocumentId: document.id,
            sourceLineId: line.id,
            vehicleId: line.vehicleId,
            custodyDimension: line.custodyDimension,
            productId: line.productId,
            movementType: VehicleCustodyMovementType.OPENING,
            qtyIn: line.custodyDimension === CustodyDimension.STOCK && qty >= 0 ? qty : 0,
            qtyOut: line.custodyDimension === CustodyDimension.STOCK && qty < 0 ? Math.abs(qty) : 0,
            signedQty: line.custodyDimension === CustodyDimension.STOCK ? qty : null,
            amountIn: line.custodyDimension === CustodyDimension.CASH && amount >= 0 ? amount : 0,
            amountOut:
              line.custodyDimension === CustodyDimension.CASH && amount < 0 ? Math.abs(amount) : 0,
            signedAmount: line.custodyDimension === CustodyDimension.CASH ? amount : null,
          },
        });
        await this.updateVehicleCustodyBalance(tx, {
          distributionTripId: document.id,
          vehicleId: line.vehicleId,
          custodyDimension: line.custodyDimension,
          productId: line.productId,
          qtyDelta: line.custodyDimension === CustodyDimension.STOCK ? qty : undefined,
          amountDelta: line.custodyDimension === CustodyDimension.CASH ? amount : undefined,
        });
      }
    }
  }

  async postPurchaseInvoice(
    tx: Tx,
    invoice: any,
    lines: any[],
    reverse = false,
  ) {
    const sign = reverse ? -1 : 1;

    for (const line of lines) {
      const qty = Number(line.qty) * sign;
      await tx.stockLedgerEntry.create({
        data: {
          postingDate: invoice.postingDate,
          sourceDocumentType: 'PurchaseInvoice',
          sourceDocumentId: invoice.id,
          sourceLineId: line.id,
          productId: line.productId,
          storageLocationId: invoice.storageLocationId,
          movementType: reverse ? StockMovementType.ADJUSTMENT_OUT : StockMovementType.PURCHASE_RECEIPT,
          qtyIn: qty > 0 ? qty : 0,
          qtyOut: qty < 0 ? Math.abs(qty) : 0,
          signedQty: qty,
          unitCost: line.unitPrice,
          lineValue: line.lineTotal,
        },
      });
      await this.updateInventoryBalance(tx, line.productId, invoice.storageLocationId, qty);
    }

    await tx.supplierLedgerEntry.create({
      data: {
        postingDate: invoice.postingDate,
        sourceDocumentType: 'PurchaseInvoice',
        sourceDocumentId: invoice.id,
        supplierId: invoice.supplierId,
        targetPurchaseInvoiceId: invoice.id,
        entryType: SupplierLedgerEntryType.PURCHASE,
        entrySide: reverse ? LedgerEntrySide.CREDIT : LedgerEntrySide.DEBIT,
        amount: invoice.totalAmount,
        currencyCode: 'USD',
      },
    });
    await this.updateSupplierBalance(tx, invoice.supplierId, Number(invoice.totalAmount) * sign);
  }

  async postSupplierPayment(tx: Tx, voucher: any, reverse = false) {
    const sign = reverse ? 1 : -1;

    await tx.supplierLedgerEntry.create({
      data: {
        postingDate: voucher.postingDate,
        sourceDocumentType: 'SupplierPaymentVoucher',
        sourceDocumentId: voucher.id,
        supplierId: voucher.supplierId,
        entryType: SupplierLedgerEntryType.PAYMENT,
        entrySide: reverse ? LedgerEntrySide.DEBIT : LedgerEntrySide.CREDIT,
        amount: voucher.totalAmount,
        currencyCode: 'USD',
      },
    });

    await tx.cashLedgerEntry.create({
      data: {
        postingDate: voucher.postingDate,
        sourceDocumentType: 'SupplierPaymentVoucher',
        sourceDocumentId: voucher.id,
        cashHolderId: voucher.cashHolderId,
        paymentMethodId: voucher.paymentMethodId,
        counterpartyType: CounterpartyType.SUPPLIER,
        counterpartyId: voucher.supplierId,
        movementType: reverse ? CashMovementType.IN : CashMovementType.OUT,
        amount: voucher.totalAmount,
        signedAmount: Number(voucher.totalAmount) * sign,
      },
    });

    await this.updateSupplierBalance(tx, voucher.supplierId, Number(voucher.totalAmount) * sign);
    await this.updateCashBalance(tx, voucher.cashHolderId, Number(voucher.totalAmount) * sign);
  }

  async postStockTransfer(tx: Tx, voucher: any, lines: any[], reverse = false) {
    const sourceId = reverse ? voucher.destinationLocationId : voucher.sourceLocationId;
    const destinationId = reverse ? voucher.sourceLocationId : voucher.destinationLocationId;
    const sourceLocation = await tx.storageLocation.findUnique({ where: { id: sourceId } });
    const destinationLocation = await tx.storageLocation.findUnique({ where: { id: destinationId } });
    const sourceVehicle =
      sourceLocation?.locationType === 'VEHICLE'
        ? await tx.vehicle.findFirst({ where: { storageLocationId: sourceId } })
        : null;
    const destinationVehicle =
      destinationLocation?.locationType === 'VEHICLE'
        ? await tx.vehicle.findFirst({ where: { storageLocationId: destinationId } })
        : null;

    if (!reverse) {
      await this.assertSufficientStock(tx, sourceId, lines);
    } else {
      await this.assertSufficientStock(tx, sourceId, lines);
    }

    for (const line of lines) {
      const qty = Number(line.qty);

      await tx.stockLedgerEntry.create({
        data: {
          postingDate: voucher.postingDate,
          sourceDocumentType: 'StockTransferVoucher',
          sourceDocumentId: voucher.id,
          sourceLineId: line.id,
          distributionTripId: voucher.distributionTripId,
          productId: line.productId,
          storageLocationId: sourceId,
          movementType: StockMovementType.TRANSFER_OUT,
          qtyIn: 0,
          qtyOut: qty,
          signedQty: -qty,
        },
      });

      await tx.stockLedgerEntry.create({
        data: {
          postingDate: voucher.postingDate,
          sourceDocumentType: 'StockTransferVoucher',
          sourceDocumentId: voucher.id,
          sourceLineId: line.id,
          distributionTripId: voucher.distributionTripId,
          productId: line.productId,
          storageLocationId: destinationId,
          movementType: StockMovementType.TRANSFER_IN,
          qtyIn: qty,
          qtyOut: 0,
          signedQty: qty,
        },
      });

      await this.updateInventoryBalance(tx, line.productId, sourceId, -qty);
      await this.updateInventoryBalance(tx, line.productId, destinationId, qty);

      if (voucher.distributionTripId && sourceVehicle) {
        await tx.vehicleCustodyLedgerEntry.create({
          data: {
            postingDate: voucher.postingDate,
            sourceDocumentType: 'StockTransferVoucher',
            sourceDocumentId: voucher.id,
            sourceLineId: line.id,
            distributionTripId: voucher.distributionTripId,
            vehicleId: sourceVehicle.id,
            custodyDimension: CustodyDimension.STOCK,
            productId: line.productId,
            movementType: VehicleCustodyMovementType.RETURN_OUT,
            qtyOut: qty,
            signedQty: -qty,
          },
        });
        await this.updateVehicleCustodyBalance(tx, {
          distributionTripId: voucher.distributionTripId,
          vehicleId: sourceVehicle.id,
          custodyDimension: CustodyDimension.STOCK,
          productId: line.productId,
          qtyDelta: -qty,
        });
      }

      if (voucher.distributionTripId && destinationVehicle) {
        await tx.vehicleCustodyLedgerEntry.create({
          data: {
            postingDate: voucher.postingDate,
            sourceDocumentType: 'StockTransferVoucher',
            sourceDocumentId: voucher.id,
            sourceLineId: line.id,
            distributionTripId: voucher.distributionTripId,
            vehicleId: destinationVehicle.id,
            custodyDimension: CustodyDimension.STOCK,
            productId: line.productId,
            movementType: VehicleCustodyMovementType.LOAD_IN,
            qtyIn: qty,
            signedQty: qty,
          },
        });
        await this.updateVehicleCustodyBalance(tx, {
          distributionTripId: voucher.distributionTripId,
          vehicleId: destinationVehicle.id,
          custodyDimension: CustodyDimension.STOCK,
          productId: line.productId,
          qtyDelta: qty,
        });
      }
    }
  }

  async postSalesInvoice(tx: Tx, invoice: any, lines: any[], reverse = false) {
    const hasVehicleSource = Boolean(invoice.vehicleId);
    const sourceLocationId = invoice.storageLocationId;
    let vehicle: { id: string; cashHolderId: string; storageLocationId: string } | null = null;

    if (hasVehicleSource) {
      vehicle = await tx.vehicle.findUnique({ where: { id: invoice.vehicleId } });
      if (!vehicle) {
        throw new BadRequestException('Vehicle not found.');
      }
    }

    const effectiveSourceLocationId = sourceLocationId ?? vehicle?.storageLocationId;
    if (!effectiveSourceLocationId) {
      throw new BadRequestException('Sales invoice source location is not configured.');
    }

    if (!reverse) {
      await this.assertSufficientStock(tx, effectiveSourceLocationId, lines);
    }

    const sign = reverse ? 1 : -1;

    for (const line of lines) {
      const qty = Number(line.qty) * sign;
      await tx.stockLedgerEntry.create({
        data: {
          postingDate: invoice.postingDate,
          sourceDocumentType: 'SalesInvoice',
          sourceDocumentId: invoice.id,
          sourceLineId: line.id,
          distributionTripId: invoice.distributionTripId,
          productId: line.productId,
          storageLocationId: effectiveSourceLocationId,
          movementType: reverse ? StockMovementType.RETURN_IN : StockMovementType.SALE_OUT,
          qtyIn: qty > 0 ? qty : 0,
          qtyOut: qty < 0 ? Math.abs(qty) : 0,
          signedQty: qty,
        },
      });
      await this.updateInventoryBalance(tx, line.productId, effectiveSourceLocationId, qty);

      if (vehicle && invoice.distributionTripId) {
        await tx.vehicleCustodyLedgerEntry.create({
          data: {
            postingDate: invoice.postingDate,
            sourceDocumentType: 'SalesInvoice',
            sourceDocumentId: invoice.id,
            sourceLineId: line.id,
            distributionTripId: invoice.distributionTripId,
            vehicleId: invoice.vehicleId,
            custodyDimension: CustodyDimension.STOCK,
            productId: line.productId,
            movementType: VehicleCustodyMovementType.SALE_OUT,
            qtyOut: qty < 0 ? Math.abs(qty) : 0,
            qtyIn: qty > 0 ? qty : 0,
            signedQty: qty,
          },
        });
        await this.updateVehicleCustodyBalance(tx, {
          distributionTripId: invoice.distributionTripId,
          vehicleId: invoice.vehicleId,
          custodyDimension: CustodyDimension.STOCK,
          productId: line.productId,
          qtyDelta: qty,
        });
      }
    }

    const creditDelta = Number(invoice.creditAmount) * (reverse ? -1 : 1);
    if (creditDelta !== 0) {
      await tx.customerLedgerEntry.create({
        data: {
          postingDate: invoice.postingDate,
          sourceDocumentType: 'SalesInvoice',
          sourceDocumentId: invoice.id,
          distributionTripId: invoice.distributionTripId,
          customerId: invoice.customerId,
          targetSalesInvoiceId: invoice.id,
          entryType: CustomerLedgerEntryType.SALE,
          entrySide: reverse ? LedgerEntrySide.CREDIT : LedgerEntrySide.DEBIT,
          amount: invoice.creditAmount,
          currencyCode: 'USD',
          dueDate: invoice.dueDate,
        },
      });
      await this.updateCustomerBalance(tx, invoice.customerId, creditDelta);
    }

    const cashDelta = Number(invoice.cashAmount) * (reverse ? -1 : 1);
    if (cashDelta !== 0) {
      const cashHolderId = invoice.cashHolderId ?? vehicle?.cashHolderId;
      if (!cashHolderId) {
        throw new BadRequestException('Cash holder is required for cash sales.');
      }

      await tx.cashLedgerEntry.create({
        data: {
          postingDate: invoice.postingDate,
          sourceDocumentType: 'SalesInvoice',
          sourceDocumentId: invoice.id,
          distributionTripId: invoice.distributionTripId,
          cashHolderId,
          counterpartyType: CounterpartyType.CUSTOMER,
          counterpartyId: invoice.customerId,
          movementType: reverse ? CashMovementType.OUT : CashMovementType.IN,
          amount: invoice.cashAmount,
          signedAmount: cashDelta,
        },
      });
      await this.updateCashBalance(tx, cashHolderId, cashDelta);

      if (vehicle && invoice.distributionTripId) {
        await tx.vehicleCustodyLedgerEntry.create({
          data: {
            postingDate: invoice.postingDate,
            sourceDocumentType: 'SalesInvoice',
            sourceDocumentId: invoice.id,
            distributionTripId: invoice.distributionTripId,
            vehicleId: invoice.vehicleId,
            custodyDimension: CustodyDimension.CASH,
            movementType: VehicleCustodyMovementType.CASH_SALE_IN,
            amountIn: cashDelta > 0 ? cashDelta : 0,
            amountOut: cashDelta < 0 ? Math.abs(cashDelta) : 0,
            signedAmount: cashDelta,
          },
        });
        await this.updateVehicleCustodyBalance(tx, {
          distributionTripId: invoice.distributionTripId,
          vehicleId: invoice.vehicleId,
          custodyDimension: CustodyDimension.CASH,
          amountDelta: cashDelta,
        });
      }
    }
  }

  async postReceipt(tx: Tx, voucher: any, reverse = false) {
    const signedDelta = Number(voucher.totalAmount) * (reverse ? -1 : 1);

    await tx.customerLedgerEntry.create({
      data: {
        postingDate: voucher.postingDate,
        sourceDocumentType: 'ReceiptVoucher',
        sourceDocumentId: voucher.id,
        distributionTripId: voucher.distributionTripId,
        customerId: voucher.customerId,
        entryType: CustomerLedgerEntryType.RECEIPT,
        entrySide: reverse ? LedgerEntrySide.DEBIT : LedgerEntrySide.CREDIT,
        amount: voucher.totalAmount,
        currencyCode: 'USD',
      },
    });

    await tx.cashLedgerEntry.create({
      data: {
        postingDate: voucher.postingDate,
        sourceDocumentType: 'ReceiptVoucher',
        sourceDocumentId: voucher.id,
        distributionTripId: voucher.distributionTripId,
        cashHolderId: voucher.cashHolderId,
        paymentMethodId: voucher.paymentMethodId,
        counterpartyType: CounterpartyType.CUSTOMER,
        counterpartyId: voucher.customerId,
        movementType: reverse ? CashMovementType.OUT : CashMovementType.IN,
        amount: voucher.totalAmount,
        signedAmount: signedDelta,
      },
    });

    await this.updateCustomerBalance(tx, voucher.customerId, -signedDelta);
    await this.updateCashBalance(tx, voucher.cashHolderId, signedDelta);

    const vehicle = voucher.distributionTripId
      ? await tx.vehicle.findFirst({ where: { cashHolderId: voucher.cashHolderId } })
      : null;

    if (vehicle && voucher.distributionTripId) {
      await tx.vehicleCustodyLedgerEntry.create({
        data: {
          postingDate: voucher.postingDate,
          sourceDocumentType: 'ReceiptVoucher',
          sourceDocumentId: voucher.id,
          distributionTripId: voucher.distributionTripId,
          vehicleId: vehicle.id,
          custodyDimension: CustodyDimension.CASH,
          movementType: VehicleCustodyMovementType.RECEIPT_IN,
          amountIn: signedDelta > 0 ? signedDelta : 0,
          amountOut: signedDelta < 0 ? Math.abs(signedDelta) : 0,
          signedAmount: signedDelta,
        },
      });
      await this.updateVehicleCustodyBalance(tx, {
        distributionTripId: voucher.distributionTripId,
        vehicleId: vehicle.id,
        custodyDimension: CustodyDimension.CASH,
        amountDelta: signedDelta,
      });
    }
  }

  async postExpense(tx: Tx, voucher: any, reverse = false) {
    const signedDelta = Number(voucher.totalAmount) * (reverse ? 1 : -1);

    await tx.cashLedgerEntry.create({
      data: {
        postingDate: voucher.postingDate,
        sourceDocumentType: 'ExpenseVoucher',
        sourceDocumentId: voucher.id,
        cashHolderId: voucher.cashHolderId,
        paymentMethodId: voucher.paymentMethodId,
        counterpartyType: CounterpartyType.OTHER,
        movementType: reverse ? CashMovementType.IN : CashMovementType.OUT,
        amount: voucher.totalAmount,
        signedAmount: signedDelta,
      },
    });

    await this.updateCashBalance(tx, voucher.cashHolderId, signedDelta);
  }

  async postSalesReturn(tx: Tx, voucher: any, lines: any[], reverse = false) {
    const sign = reverse ? -1 : 1;
    const sourceInvoice = await tx.salesInvoice.findUnique({
      where: { id: voucher.sourceSalesInvoiceId },
    });
    for (const line of lines) {
      const qty = Number(line.qty) * sign;
      await tx.stockLedgerEntry.create({
        data: {
          postingDate: voucher.postingDate,
          sourceDocumentType: 'SalesReturnVoucher',
          sourceDocumentId: voucher.id,
          sourceLineId: line.id,
          distributionTripId: voucher.distributionTripId,
          productId: line.productId,
          storageLocationId: voucher.returnLocationId,
          movementType: qty > 0 ? StockMovementType.RETURN_IN : StockMovementType.SALE_OUT,
          qtyIn: qty > 0 ? qty : 0,
          qtyOut: qty < 0 ? Math.abs(qty) : 0,
          signedQty: qty,
        },
      });
      await this.updateInventoryBalance(tx, line.productId, voucher.returnLocationId, qty);

      if (sourceInvoice?.vehicleId) {
        await tx.vehicleCustodyLedgerEntry.create({
          data: {
            postingDate: voucher.postingDate,
            sourceDocumentType: 'SalesReturnVoucher',
            sourceDocumentId: voucher.id,
            sourceLineId: line.id,
            distributionTripId: voucher.distributionTripId ?? sourceInvoice.distributionTripId,
            vehicleId: sourceInvoice.vehicleId,
            custodyDimension: CustodyDimension.STOCK,
            productId: line.productId,
            movementType: VehicleCustodyMovementType.CUSTOMER_RETURN_IN,
            qtyIn: qty > 0 ? qty : 0,
            qtyOut: qty < 0 ? Math.abs(qty) : 0,
            signedQty: qty,
          },
        });
        await this.updateVehicleCustodyBalance(tx, {
          distributionTripId: voucher.distributionTripId ?? sourceInvoice.distributionTripId,
          vehicleId: sourceInvoice.vehicleId,
          custodyDimension: CustodyDimension.STOCK,
          productId: line.productId,
          qtyDelta: qty,
        });
      }
    }

    const totalAmount = Number(voucher.totalAmount ?? 0);
    let customerCreditImpact = 0;

    if (reverse) {
      const postedReturnEntries = await tx.customerLedgerEntry.findMany({
        where: {
          sourceDocumentType: 'SalesReturnVoucher',
          sourceDocumentId: voucher.id,
          entryType: CustomerLedgerEntryType.RETURN,
          entryStatus: LedgerEntryStatus.POSTED,
        },
        select: {
          amount: true,
        },
      });
      customerCreditImpact = postedReturnEntries.reduce((sum, entry) => sum + Number(entry.amount), 0);
    } else {
      const sourceOutstanding = Math.max(Number(sourceInvoice?.outstandingAmount ?? 0), 0);
      customerCreditImpact = Math.min(totalAmount, sourceOutstanding);
    }

    if (customerCreditImpact > 0) {
      const customerLedgerAmount = roundPostingMoney(customerCreditImpact);
      await tx.customerLedgerEntry.create({
        data: {
          postingDate: voucher.postingDate,
          sourceDocumentType: 'SalesReturnVoucher',
          sourceDocumentId: voucher.id,
          distributionTripId: voucher.distributionTripId,
          customerId: voucher.customerId,
          targetSalesInvoiceId: voucher.sourceSalesInvoiceId,
          entryType: CustomerLedgerEntryType.RETURN,
          entrySide: reverse ? LedgerEntrySide.DEBIT : LedgerEntrySide.CREDIT,
          amount: customerLedgerAmount,
          currencyCode: 'USD',
        },
      });
      await this.updateCustomerBalance(
        tx,
        voucher.customerId,
        Number(customerLedgerAmount) * (reverse ? 1 : -1),
      );
    }

    if (Number(voucher.cashRefundAmount) > 0) {
      if (sourceInvoice) {
        const cashDelta = Number(voucher.cashRefundAmount) * (reverse ? 1 : -1);
        const sourceCashHolderId = sourceInvoice.cashHolderId;
        const vehicle = sourceInvoice.vehicleId
          ? await tx.vehicle.findUnique({ where: { id: sourceInvoice.vehicleId } })
          : null;
        const cashHolderId = sourceCashHolderId ?? vehicle?.cashHolderId;
        if (!cashHolderId) {
          throw new BadRequestException('Cash holder is required to post sales return cash refund.');
        }

        await tx.cashLedgerEntry.create({
          data: {
            postingDate: voucher.postingDate,
            sourceDocumentType: 'SalesReturnVoucher',
            sourceDocumentId: voucher.id,
            distributionTripId: voucher.distributionTripId,
            cashHolderId,
            counterpartyType: CounterpartyType.CUSTOMER,
            counterpartyId: voucher.customerId,
            movementType: reverse ? CashMovementType.IN : CashMovementType.OUT,
            amount: voucher.cashRefundAmount,
            signedAmount: cashDelta,
          },
        });
        await this.updateCashBalance(tx, cashHolderId, cashDelta);

        if (vehicle && (voucher.distributionTripId ?? sourceInvoice.distributionTripId)) {
          await tx.vehicleCustodyLedgerEntry.create({
            data: {
              postingDate: voucher.postingDate,
              sourceDocumentType: 'SalesReturnVoucher',
              sourceDocumentId: voucher.id,
              distributionTripId: voucher.distributionTripId ?? sourceInvoice.distributionTripId,
              vehicleId: vehicle.id,
              custodyDimension: CustodyDimension.CASH,
              movementType: VehicleCustodyMovementType.REFUND_OUT,
              amountIn: cashDelta > 0 ? cashDelta : 0,
              amountOut: cashDelta < 0 ? Math.abs(cashDelta) : 0,
              signedAmount: cashDelta,
            },
          });
          await this.updateVehicleCustodyBalance(tx, {
            distributionTripId: voucher.distributionTripId ?? sourceInvoice.distributionTripId,
            vehicleId: vehicle.id,
            custodyDimension: CustodyDimension.CASH,
            amountDelta: cashDelta,
          });
        }
      }
    }
  }

  async postStockAdjustment(tx: Tx, voucher: any, lines: any[], reverse = false) {
    for (const line of lines) {
      const signedQtyBase =
        line.adjustmentDirection === AdjustmentDirection.INCREASE ? Number(line.qty) : -Number(line.qty);
      const signedQty = reverse ? -signedQtyBase : signedQtyBase;

      await tx.stockLedgerEntry.create({
        data: {
          postingDate: voucher.postingDate,
          sourceDocumentType: 'StockAdjustmentVoucher',
          sourceDocumentId: voucher.id,
          sourceLineId: line.id,
          distributionTripId: voucher.distributionTripId,
          productId: line.productId,
          storageLocationId: voucher.storageLocationId,
          movementType:
            signedQty >= 0 ? StockMovementType.ADJUSTMENT_IN : StockMovementType.ADJUSTMENT_OUT,
          qtyIn: signedQty >= 0 ? signedQty : 0,
          qtyOut: signedQty < 0 ? Math.abs(signedQty) : 0,
          signedQty,
          unitCost: line.unitCost,
          lineValue: line.lineValue,
        },
      });

      await this.updateInventoryBalance(
        tx,
        line.productId,
        voucher.storageLocationId,
        signedQty,
      );
    }
  }

  private async getWarehouseAvailabilityHint(tx: Tx, productId: string, excludeLocationId: string) {
    const warehouseBalances = await tx.inventoryBalance.findMany({
      where: {
        productId,
        storageLocationId: { not: excludeLocationId },
        qtyOnHand: { gt: 0 },
      },
      select: {
        storageLocationId: true,
        qtyOnHand: true,
      },
    });

    const locationIds = Array.from(new Set(warehouseBalances.map((item) => item.storageLocationId)));
    if (locationIds.length === 0) {
      return '';
    }

    const locations = await tx.storageLocation.findMany({
      where: { id: { in: locationIds } },
      select: { id: true, name: true, code: true, locationType: true },
    });
    const locationMap = new Map(locations.map((item) => [item.id, item]));

    const warehouseOnly = warehouseBalances.filter((item) => {
      const location = locationMap.get(item.storageLocationId);
      return location?.locationType === 'WAREHOUSE';
    });

    if (warehouseOnly.length === 0) {
      return '';
    }

    return warehouseOnly
      .map((item) => {
        const location = locationMap.get(item.storageLocationId);
        const locationLabel = [location?.name, location?.code]
          .filter(Boolean)
          .join(' - ');
        return `${locationLabel}: ${Number(item.qtyOnHand ?? 0)}`;
      })
      .join(' | ');
  }
}

function roundPostingMoney(value: number) {
  return (Math.round(value * 100) / 100).toFixed(2);
}
