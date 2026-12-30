import { BadRequestException } from '@nestjs/common';
import { SequencesService } from './sequences.service';

function createPrismaMock() {
  return {
    appSetting: {
      findUnique: jest.fn(),
    },
    salesInvoice: {
      findMany: jest.fn(),
    },
    receiptVoucher: {
      findMany: jest.fn(),
    },
    purchaseInvoice: {
      findMany: jest.fn(),
    },
    product: {
      findMany: jest.fn(),
    },
  };
}

describe('SequencesService Sales Rep V1 draft numbering', () => {
  it('allows Sales Rep to request the next sales invoice document number', async () => {
    const prisma = createPrismaMock();
    const service = new SequencesService(prisma as never);

    prisma.appSetting.findUnique.mockResolvedValue({
      salesInvoicePrefix: 'SI-',
      purchaseInvoicePrefix: 'PI-',
      invoiceNumberPadding: 4,
    });
    prisma.salesInvoice.findMany.mockResolvedValue([{ documentNo: 'SI-0007' }]);

    await expect(
      service.getNextValue('sales-invoices', 'documentNo', undefined, {
        roles: ['SALES_REP'],
        operatorId: 'operator-1',
      }),
    ).resolves.toEqual({
      resourceKey: 'sales-invoices',
      fieldName: 'documentNo',
      nextValue: 'SI-0008',
    });
  });

  it('allows Sales Rep to request the next receipt voucher document number', async () => {
    const prisma = createPrismaMock();
    const service = new SequencesService(prisma as never);

    prisma.appSetting.findUnique.mockResolvedValue(null);
    prisma.receiptVoucher.findMany.mockResolvedValue([{ documentNo: 'RCPT-009' }]);

    await expect(
      service.getNextValue('receipt-vouchers', 'documentNo', undefined, {
        roles: ['SALES_REP'],
        operatorId: 'operator-1',
      }),
    ).resolves.toEqual({
      resourceKey: 'receipt-vouchers',
      fieldName: 'documentNo',
      nextValue: 'RCPT-010',
    });
  });

  it('requires a Sales Rep operator link before returning draft document numbers', async () => {
    const prisma = createPrismaMock();
    const service = new SequencesService(prisma as never);

    await expect(
      service.getNextValue('sales-invoices', 'documentNo', undefined, {
        roles: ['SALES_REP'],
        operatorId: null,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.salesInvoice.findMany).not.toHaveBeenCalled();
  });

  it('blocks Sales Rep from requesting unsupported document sequence resources', async () => {
    const prisma = createPrismaMock();
    const service = new SequencesService(prisma as never);

    await expect(
      service.getNextValue('purchase-invoices', 'documentNo', undefined, {
        roles: ['SALES_REP'],
        operatorId: 'operator-1',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.purchaseInvoice.findMany).not.toHaveBeenCalled();
  });

  it('blocks Sales Rep from requesting non-document number sequences', async () => {
    const prisma = createPrismaMock();
    const service = new SequencesService(prisma as never);

    await expect(
      service.getNextValue('customers', 'code', undefined, {
        roles: ['SALES_REP'],
        operatorId: 'operator-1',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('preserves existing sequence behavior for non-Sales-Rep roles', async () => {
    const prisma = createPrismaMock();
    const service = new SequencesService(prisma as never);

    prisma.appSetting.findUnique.mockResolvedValue({
      salesInvoicePrefix: 'SI-',
      purchaseInvoicePrefix: 'PI-',
      invoiceNumberPadding: 3,
    });
    prisma.purchaseInvoice.findMany.mockResolvedValue([{ documentNo: 'PI-012' }]);

    await expect(
      service.getNextValue('purchase-invoices', 'documentNo', undefined, {
        roles: ['ADMIN'],
      }),
    ).resolves.toEqual({
      resourceKey: 'purchase-invoices',
      fieldName: 'documentNo',
      nextValue: 'PI-013',
    });
  });

  it('does not apply Sales Rep mobile restrictions to multi-role back-office users', async () => {
    const prisma = createPrismaMock();
    const service = new SequencesService(prisma as never);

    prisma.product.findMany.mockResolvedValue([{ code: 'PRD-006' }]);

    await expect(
      service.getNextValue('products', 'code', undefined, {
        roles: ['ADMIN', 'SALES_REP'],
        operatorId: 'operator-1',
      }),
    ).resolves.toEqual({
      resourceKey: 'products',
      fieldName: 'code',
      nextValue: 'PRD-007',
    });
  });
});
