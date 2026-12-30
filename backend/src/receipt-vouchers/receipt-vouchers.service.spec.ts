import { NotFoundException } from '@nestjs/common';
import { ReceiptVouchersService } from './receipt-vouchers.service';

function createPrismaMock() {
  const prisma = {
    $transaction: jest.fn(),
    distributionTrip: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    receiptVoucher: {
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
    },
    receiptAllocation: {
      createMany: jest.fn(),
      findMany: jest.fn(),
    },
    salesInvoice: {
      findMany: jest.fn(),
    },
    customer: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    cashHolder: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    paymentMethod: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
  };

  prisma.$transaction.mockImplementation(
    (input: Array<Promise<unknown>> | ((tx: typeof prisma) => Promise<unknown>)) =>
      typeof input === 'function' ? input(prisma) : Promise.all(input),
  );

  return prisma;
}

describe('ReceiptVouchersService Sales Rep scoping', () => {
  it('scopes receipt list to trips owned by the logged-in Sales Rep operator', async () => {
    const prisma = createPrismaMock();
    const service = new ReceiptVouchersService(prisma as never, {} as never);

    prisma.distributionTrip.findMany.mockResolvedValue([{ id: 'trip-1' }, { id: 'trip-2' }]);
    prisma.receiptVoucher.findMany.mockResolvedValue([]);
    prisma.receiptVoucher.count.mockResolvedValue(0);

    await service.findAll({} as never, {
      roles: ['SALES_REP'],
      operatorId: 'operator-1',
    });

    expect(prisma.distributionTrip.findMany).toHaveBeenCalledWith({
      where: {
        salesRepId: 'operator-1',
        deletedAt: null,
      },
      select: { id: true },
    });
    expect(prisma.receiptVoucher.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          distributionTripId: { in: ['trip-1', 'trip-2'] },
        }),
      }),
    );
  });

  it('returns an empty receipt list when Sales Rep has no operator link', async () => {
    const prisma = createPrismaMock();
    const service = new ReceiptVouchersService(prisma as never, {} as never);

    const result = await service.findAll({} as never, {
      roles: ['SALES_REP'],
      operatorId: null,
    });

    expect(result.data).toEqual([]);
    expect(result.meta.total).toBe(0);
    expect(prisma.receiptVoucher.findMany).not.toHaveBeenCalled();
  });

  it('requires the receipt trip to belong to the logged-in Sales Rep for detail reads', async () => {
    const prisma = createPrismaMock();
    const service = new ReceiptVouchersService(prisma as never, {} as never);

    prisma.receiptVoucher.findUnique.mockResolvedValue({
      id: 'receipt-1',
      distributionTripId: 'trip-1',
      deletedAt: null,
    });
    prisma.distributionTrip.findFirst.mockResolvedValue({ id: 'trip-1' });
    prisma.receiptAllocation.findMany.mockResolvedValue([]);

    await expect(
      service.findOne('receipt-1', {
        roles: ['SALES_REP'],
        operatorId: 'operator-1',
      }),
    ).resolves.toMatchObject({
      header: { id: 'receipt-1' },
      allocations: [],
    });

    expect(prisma.distributionTrip.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'trip-1',
        salesRepId: 'operator-1',
        deletedAt: null,
      },
      select: { id: true },
    });
  });

  it('does not expose receipts from another Sales Rep trip', async () => {
    const prisma = createPrismaMock();
    const service = new ReceiptVouchersService(prisma as never, {} as never);

    prisma.receiptVoucher.findUnique.mockResolvedValue({
      id: 'receipt-1',
      distributionTripId: 'trip-1',
      deletedAt: null,
    });
    prisma.distributionTrip.findFirst.mockResolvedValue(null);

    await expect(
      service.findOne('receipt-1', {
        roles: ['SALES_REP'],
        operatorId: 'operator-2',
      }),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.receiptAllocation.findMany).not.toHaveBeenCalled();
  });

  it('preserves non-Sales-Rep list behavior', async () => {
    const prisma = createPrismaMock();
    const service = new ReceiptVouchersService(prisma as never, {} as never);

    prisma.receiptVoucher.findMany.mockResolvedValue([]);
    prisma.receiptVoucher.count.mockResolvedValue(0);

    await service.findAll({} as never, { roles: ['ADMIN'] });

    expect(prisma.distributionTrip.findMany).not.toHaveBeenCalled();
    expect(prisma.receiptVoucher.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { deletedAt: null },
      }),
    );
  });
});

describe('ReceiptVouchersService Sales Rep draft create', () => {
  it('creates a draft receipt voucher without allocations for a scoped Sales Rep trip/customer', async () => {
    const prisma = createPrismaMock();
    const service = new ReceiptVouchersService(prisma as never, {} as never);

    prisma.distributionTrip.findFirst.mockResolvedValue({
      id: 'trip-1',
      vehicleId: 'vehicle-1',
      routeAreaId: 'route-1',
    });
    prisma.distributionTrip.findMany.mockResolvedValue([{ id: 'trip-1', routeAreaId: 'route-1' }]);
    prisma.salesInvoice.findMany.mockResolvedValue([]);
    prisma.receiptVoucher.findMany.mockResolvedValue([]);
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      routeAreaId: 'route-1',
      isActive: true,
      deletedAt: null,
    });
    prisma.cashHolder.findUnique.mockResolvedValue({
      id: 'cash-1',
      holderType: 'VEHICLE',
      responsibleOperatorId: 'operator-1',
      isActive: true,
      deletedAt: null,
      vehicle: { id: 'vehicle-1' },
    });
    prisma.paymentMethod.findUnique.mockResolvedValue({
      id: 'payment-1',
      isActive: true,
      deletedAt: null,
    });
    prisma.receiptVoucher.create.mockResolvedValue({ id: 'receipt-1' });
    prisma.receiptVoucher.findUnique.mockResolvedValue({
      id: 'receipt-1',
      documentNo: 'RCPT-001',
      distributionTripId: 'trip-1',
      deletedAt: null,
    });
    prisma.receiptAllocation.findMany.mockResolvedValue([]);

    await expect(
      service.create(
        {
          documentNo: 'RCPT-001',
          documentDate: '2026-04-22',
          postingDate: '2026-04-22',
          customerId: 'customer-1',
          distributionTripId: 'trip-1',
          cashHolderId: 'cash-1',
          paymentMethodId: 'payment-1',
          totalAmount: '125.00',
          referenceNo: 'REF-1',
          notes: 'mobile draft',
        },
        {
          roles: ['SALES_REP'],
          operatorId: 'operator-1',
        },
      ),
    ).resolves.toMatchObject({
      header: { id: 'receipt-1' },
      allocations: [],
    });

    expect(prisma.receiptVoucher.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'DRAFT',
          distributionTripId: 'trip-1',
          customerId: 'customer-1',
          cashHolderId: 'cash-1',
          paymentMethodId: 'payment-1',
          totalAmount: '125.00',
          allocatedAmount: '0',
          unallocatedAmount: '125',
        }),
      }),
    );
    expect(prisma.receiptAllocation.createMany).not.toHaveBeenCalled();
  });

  it('blocks Sales Rep draft receipt create without a scoped trip', async () => {
    const prisma = createPrismaMock();
    const service = new ReceiptVouchersService(prisma as never, {} as never);

    prisma.distributionTrip.findFirst.mockResolvedValue(null);

    await expect(
      service.create(
        {
          documentNo: 'RCPT-001',
          documentDate: '2026-04-22',
          postingDate: '2026-04-22',
          customerId: 'customer-1',
          distributionTripId: 'trip-1',
          cashHolderId: 'cash-1',
          paymentMethodId: 'payment-1',
          totalAmount: '50.00',
        },
        {
          roles: ['SALES_REP'],
          operatorId: 'operator-1',
        },
      ),
    ).rejects.toThrow('Selected distribution trip is not available for this Sales Rep.');
    expect(prisma.receiptVoucher.create).not.toHaveBeenCalled();
  });

  it('blocks Sales Rep draft receipt allocations', async () => {
    const prisma = createPrismaMock();
    const service = new ReceiptVouchersService(prisma as never, {} as never);

    await expect(
      service.create(
        {
          documentNo: 'RCPT-001',
          documentDate: '2026-04-22',
          postingDate: '2026-04-22',
          customerId: 'customer-1',
          distributionTripId: 'trip-1',
          cashHolderId: 'cash-1',
          paymentMethodId: 'payment-1',
          totalAmount: '50.00',
          allocations: [{ salesInvoiceId: 'invoice-1', allocatedAmount: '10.00' }],
        },
        {
          roles: ['SALES_REP'],
          operatorId: 'operator-1',
        },
      ),
    ).rejects.toThrow('Sales Rep mobile receipts do not support allocations.');
    expect(prisma.receiptVoucher.create).not.toHaveBeenCalled();
  });

  it('blocks inactive payment methods for Sales Rep draft receipts', async () => {
    const prisma = createPrismaMock();
    const service = new ReceiptVouchersService(prisma as never, {} as never);

    prisma.distributionTrip.findFirst.mockResolvedValue({
      id: 'trip-1',
      vehicleId: 'vehicle-1',
      routeAreaId: 'route-1',
    });
    prisma.distributionTrip.findMany.mockResolvedValue([{ id: 'trip-1', routeAreaId: 'route-1' }]);
    prisma.salesInvoice.findMany.mockResolvedValue([]);
    prisma.receiptVoucher.findMany.mockResolvedValue([]);
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      routeAreaId: 'route-1',
      isActive: true,
      deletedAt: null,
    });
    prisma.cashHolder.findUnique.mockResolvedValue({
      id: 'cash-1',
      holderType: 'VEHICLE',
      responsibleOperatorId: 'operator-1',
      isActive: true,
      deletedAt: null,
      vehicle: { id: 'vehicle-1' },
    });
    prisma.paymentMethod.findUnique.mockResolvedValue({
      id: 'payment-1',
      isActive: false,
      deletedAt: null,
    });

    await expect(
      service.create(
        {
          documentNo: 'RCPT-001',
          documentDate: '2026-04-22',
          postingDate: '2026-04-22',
          customerId: 'customer-1',
          distributionTripId: 'trip-1',
          cashHolderId: 'cash-1',
          paymentMethodId: 'payment-1',
          totalAmount: '50.00',
        },
        {
          roles: ['SALES_REP'],
          operatorId: 'operator-1',
        },
      ),
    ).rejects.toThrow('Selected payment method is not active.');
  });
});
