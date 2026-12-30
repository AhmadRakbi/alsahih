import { NotFoundException } from '@nestjs/common';
import { SalesInvoicesService } from './sales-invoices.service';

function createPrismaMock() {
  const prisma = {
    $transaction: jest.fn(),
    distributionTrip: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
    },
    salesInvoice: {
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
    },
    salesInvoiceLine: {
      createMany: jest.fn(),
      findMany: jest.fn(),
    },
    customer: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    receiptVoucher: {
      findMany: jest.fn(),
    },
    product: {
      findMany: jest.fn(),
    },
    vehicle: {
      findMany: jest.fn(),
    },
    storageLocation: {
      findMany: jest.fn(),
    },
    cashHolder: {
      findMany: jest.fn(),
    },
  };

  prisma.$transaction.mockImplementation(
    (input: Array<Promise<unknown>> | ((tx: typeof prisma) => Promise<unknown>)) =>
      typeof input === 'function' ? input(prisma) : Promise.all(input),
  );

  return prisma;
}

describe('SalesInvoicesService Sales Rep scoping', () => {
  it('scopes invoice list to trips owned by the logged-in Sales Rep operator', async () => {
    const prisma = createPrismaMock();
    const service = new SalesInvoicesService(prisma as never, {} as never);

    prisma.distributionTrip.findMany.mockResolvedValue([{ id: 'trip-1' }, { id: 'trip-2' }]);
    prisma.salesInvoice.findMany.mockResolvedValue([]);
    prisma.salesInvoice.count.mockResolvedValue(0);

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
    expect(prisma.salesInvoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          distributionTripId: { in: ['trip-1', 'trip-2'] },
        }),
      }),
    );
  });

  it('does not expose direct or unowned invoices to Sales Rep list reads', async () => {
    const prisma = createPrismaMock();
    const service = new SalesInvoicesService(prisma as never, {} as never);

    prisma.distributionTrip.findMany.mockResolvedValue([{ id: 'trip-1' }]);

    const result = await service.findAll({ distributionTripId: 'trip-2' } as never, {
      roles: ['SALES_REP'],
      operatorId: 'operator-1',
    });

    expect(result.data).toEqual([]);
    expect(result.meta.total).toBe(0);
    expect(prisma.salesInvoice.findMany).not.toHaveBeenCalled();
  });

  it('requires the invoice trip to belong to the logged-in Sales Rep for detail reads', async () => {
    const prisma = createPrismaMock();
    const service = new SalesInvoicesService(prisma as never, {} as never);

    prisma.salesInvoice.findUnique.mockResolvedValue({
      id: 'invoice-1',
      distributionTripId: 'trip-1',
      deletedAt: null,
    });
    prisma.distributionTrip.findFirst.mockResolvedValue({ id: 'trip-1' });
    prisma.salesInvoiceLine.findMany.mockResolvedValue([]);

    await expect(
      service.findOne('invoice-1', {
        roles: ['SALES_REP'],
        operatorId: 'operator-1',
      }),
    ).resolves.toMatchObject({
      header: { id: 'invoice-1' },
      lines: [],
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

  it('does not expose invoices from another Sales Rep trip', async () => {
    const prisma = createPrismaMock();
    const service = new SalesInvoicesService(prisma as never, {} as never);

    prisma.salesInvoice.findUnique.mockResolvedValue({
      id: 'invoice-1',
      distributionTripId: 'trip-1',
      deletedAt: null,
    });
    prisma.distributionTrip.findFirst.mockResolvedValue(null);

    await expect(
      service.findOne('invoice-1', {
        roles: ['SALES_REP'],
        operatorId: 'operator-2',
      }),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.salesInvoiceLine.findMany).not.toHaveBeenCalled();
  });

  it('preserves non-Sales-Rep list behavior', async () => {
    const prisma = createPrismaMock();
    const service = new SalesInvoicesService(prisma as never, {} as never);

    prisma.salesInvoice.findMany.mockResolvedValue([]);
    prisma.salesInvoice.count.mockResolvedValue(0);

    await service.findAll({} as never, { roles: ['ADMIN'] });

    expect(prisma.distributionTrip.findMany).not.toHaveBeenCalled();
    expect(prisma.salesInvoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { deletedAt: null },
      }),
    );
  });
});

describe('SalesInvoicesService Sales Rep draft create', () => {
  it('creates a draft sales invoice when the Sales Rep uses an owned open trip and scoped customer', async () => {
    const prisma = createPrismaMock();
    const service = new SalesInvoicesService(prisma as never, {} as never);

    prisma.distributionTrip.findFirst.mockResolvedValue({ id: 'trip-1' });
    prisma.distributionTrip.findMany.mockResolvedValue([{ id: 'trip-1', routeAreaId: 'route-1' }]);
    prisma.salesInvoice.findMany.mockResolvedValue([]);
    prisma.receiptVoucher.findMany.mockResolvedValue([]);
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      routeAreaId: 'route-1',
      isActive: true,
      deletedAt: null,
    });
    prisma.product.findMany.mockResolvedValue([{ id: 'product-1', baseUnitId: 'unit-1' }]);
    prisma.distributionTrip.findUnique.mockResolvedValue({
      id: 'trip-1',
      status: 'OPEN',
      vehicleId: 'vehicle-1',
    });
    prisma.salesInvoice.create.mockResolvedValue({ id: 'invoice-1' });
    prisma.salesInvoiceLine.createMany.mockResolvedValue({ count: 1 });
    prisma.salesInvoice.findUnique.mockResolvedValue({
      id: 'invoice-1',
      documentNo: 'SI-001',
      distributionTripId: 'trip-1',
      deletedAt: null,
    });
    prisma.salesInvoiceLine.findMany.mockResolvedValue([]);

    await expect(
      service.create(
        {
          documentNo: 'SI-001',
          documentDate: '2026-04-21',
          postingDate: '2026-04-21',
          distributionTripId: 'trip-1',
          vehicleId: 'vehicle-1',
          customerId: 'customer-1',
          paymentMode: 'CASH',
          subtotalAmount: '25.00',
          discountAmount: '0',
          taxAmount: '0',
          totalAmount: '25.00',
          cashAmount: '25.00',
          creditAmount: '0',
          lines: [
            {
              productId: 'product-1',
              unitId: 'unit-1',
              qty: '2',
              unitPrice: '12.5',
              discountAmount: '0',
            },
          ],
        },
        {
          roles: ['SALES_REP'],
          operatorId: 'operator-1',
        },
      ),
    ).resolves.toMatchObject({
      header: { id: 'invoice-1' },
      lines: [],
    });

    expect(prisma.salesInvoice.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'DRAFT',
          distributionTripId: 'trip-1',
          customerId: 'customer-1',
        }),
      }),
    );
  });

  it('blocks draft create when the selected trip is outside the Sales Rep scope', async () => {
    const prisma = createPrismaMock();
    const service = new SalesInvoicesService(prisma as never, {} as never);

    prisma.distributionTrip.findFirst.mockResolvedValue(null);

    await expect(
      service.create(
        {
          documentNo: 'SI-001',
          documentDate: '2026-04-21',
          postingDate: '2026-04-21',
          distributionTripId: 'trip-1',
          vehicleId: 'vehicle-1',
          customerId: 'customer-1',
          paymentMode: 'CASH',
          subtotalAmount: '10.00',
          totalAmount: '10.00',
          cashAmount: '10.00',
          creditAmount: '0',
          lines: [
            {
              productId: 'product-1',
              unitId: 'unit-1',
              qty: '1',
              unitPrice: '10',
            },
          ],
        },
        {
          roles: ['SALES_REP'],
          operatorId: 'operator-1',
        },
      ),
    ).rejects.toThrow('Selected distribution trip is not available for this Sales Rep.');

    expect(prisma.salesInvoice.create).not.toHaveBeenCalled();
  });

  it('blocks draft create when the selected customer is outside the Sales Rep scope', async () => {
    const prisma = createPrismaMock();
    const service = new SalesInvoicesService(prisma as never, {} as never);

    prisma.distributionTrip.findFirst.mockResolvedValue({ id: 'trip-1' });
    prisma.distributionTrip.findMany.mockResolvedValue([{ id: 'trip-1', routeAreaId: 'route-1' }]);
    prisma.salesInvoice.findMany.mockResolvedValue([]);
    prisma.receiptVoucher.findMany.mockResolvedValue([]);
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      routeAreaId: 'route-9',
      isActive: true,
      deletedAt: null,
    });

    await expect(
      service.create(
        {
          documentNo: 'SI-001',
          documentDate: '2026-04-21',
          postingDate: '2026-04-21',
          distributionTripId: 'trip-1',
          vehicleId: 'vehicle-1',
          customerId: 'customer-1',
          paymentMode: 'CASH',
          subtotalAmount: '10.00',
          totalAmount: '10.00',
          cashAmount: '10.00',
          creditAmount: '0',
          lines: [
            {
              productId: 'product-1',
              unitId: 'unit-1',
              qty: '1',
              unitPrice: '10',
            },
          ],
        },
        {
          roles: ['SALES_REP'],
          operatorId: 'operator-1',
        },
      ),
    ).rejects.toThrow('Selected customer is not available for this Sales Rep.');
  });

  it('blocks draft create when the line unit does not match the safe product unit path', async () => {
    const prisma = createPrismaMock();
    const service = new SalesInvoicesService(prisma as never, {} as never);

    prisma.distributionTrip.findFirst.mockResolvedValue({ id: 'trip-1' });
    prisma.distributionTrip.findMany.mockResolvedValue([{ id: 'trip-1', routeAreaId: 'route-1' }]);
    prisma.salesInvoice.findMany.mockResolvedValue([]);
    prisma.receiptVoucher.findMany.mockResolvedValue([]);
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      routeAreaId: 'route-1',
      isActive: true,
      deletedAt: null,
    });
    prisma.product.findMany.mockResolvedValue([{ id: 'product-1', baseUnitId: 'unit-1' }]);

    await expect(
      service.create(
        {
          documentNo: 'SI-001',
          documentDate: '2026-04-21',
          postingDate: '2026-04-21',
          distributionTripId: 'trip-1',
          vehicleId: 'vehicle-1',
          customerId: 'customer-1',
          paymentMode: 'CASH',
          subtotalAmount: '10.00',
          totalAmount: '10.00',
          cashAmount: '10.00',
          creditAmount: '0',
          lines: [
            {
              productId: 'product-1',
              unitId: 'unit-9',
              qty: '1',
              unitPrice: '10',
            },
          ],
        },
        {
          roles: ['SALES_REP'],
          operatorId: 'operator-1',
        },
      ),
    ).rejects.toThrow('Sales Rep mobile lines must use the default unit in line 1.');
  });
});

