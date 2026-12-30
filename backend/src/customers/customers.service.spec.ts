import { NotFoundException } from '@nestjs/common';
import { CustomersService } from './customers.service';

function createPrismaMock() {
  return {
    $transaction: jest.fn((calls: Array<Promise<unknown>>) => Promise.all(calls)),
    customer: {
      create: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    customerBalance: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    distributionTrip: {
      findMany: jest.fn(),
    },
    salesInvoice: {
      findMany: jest.fn(),
    },
    receiptVoucher: {
      findMany: jest.fn(),
    },
    salesReturnVoucher: {
      findMany: jest.fn(),
    },
  };
}

describe('CustomersService Sales Rep scoping', () => {
  it('scopes customer list to owned trip route areas and prior owned-trip documents', async () => {
    const prisma = createPrismaMock();
    const service = new CustomersService(prisma as never);

    prisma.distributionTrip.findMany.mockResolvedValue([
      { id: 'trip-1', routeAreaId: 'area-1' },
      { id: 'trip-2', routeAreaId: null },
    ]);
    prisma.salesInvoice.findMany.mockResolvedValue([{ customerId: 'customer-invoice' }]);
    prisma.receiptVoucher.findMany.mockResolvedValue([{ customerId: 'customer-receipt' }]);
    prisma.customer.findMany.mockResolvedValue([]);
    prisma.customer.count.mockResolvedValue(0);
    prisma.customerBalance.findMany.mockResolvedValue([]);

    await service.findAll({} as never, {
      roles: ['SALES_REP'],
      operatorId: 'operator-1',
    });

    expect(prisma.distributionTrip.findMany).toHaveBeenCalledWith({
      where: {
        salesRepId: 'operator-1',
        deletedAt: null,
      },
      select: {
        id: true,
        routeAreaId: true,
      },
    });
    expect(prisma.customer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            { deletedAt: null },
            {
              OR: [
                { routeAreaId: { in: ['area-1'] } },
                { id: { in: ['customer-invoice', 'customer-receipt'] } },
              ],
            },
          ],
        },
      }),
    );
  });

  it('returns an empty customer list when Sales Rep has no operator link', async () => {
    const prisma = createPrismaMock();
    const service = new CustomersService(prisma as never);

    const result = await service.findAll({} as never, {
      roles: ['SALES_REP'],
      operatorId: null,
    });

    expect(result.data).toEqual([]);
    expect(result.meta.total).toBe(0);
    expect(prisma.customer.findMany).not.toHaveBeenCalled();
  });

  it('allows Sales Rep customer detail for customers in owned trip route areas', async () => {
    const prisma = createPrismaMock();
    const service = new CustomersService(prisma as never);

    prisma.distributionTrip.findMany.mockResolvedValue([{ id: 'trip-1', routeAreaId: 'area-1' }]);
    prisma.salesInvoice.findMany.mockResolvedValue([]);
    prisma.receiptVoucher.findMany.mockResolvedValue([]);
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      routeAreaId: 'area-1',
      deletedAt: null,
    });
    prisma.customerBalance.findUnique.mockResolvedValue(null);

    await expect(
      service.findOne('customer-1', {
        roles: ['SALES_REP'],
        operatorId: 'operator-1',
      }),
    ).resolves.toMatchObject({
      id: 'customer-1',
      outstandingAmount: 0,
    });

    expect(prisma.salesInvoice.findMany.mock.calls.at(-1)?.[0].where).toMatchObject({
      customerId: 'customer-1',
      deletedAt: null,
      distributionTripId: { in: ['trip-1'] },
    });
    expect(prisma.receiptVoucher.findMany.mock.calls.at(-1)?.[0].where).toMatchObject({
      customerId: 'customer-1',
      deletedAt: null,
      distributionTripId: { in: ['trip-1'] },
    });
    expect(prisma.salesReturnVoucher.findMany).not.toHaveBeenCalled();
  });

  it('does not expose customer detail outside Sales Rep route areas or prior owned-trip documents', async () => {
    const prisma = createPrismaMock();
    const service = new CustomersService(prisma as never);

    prisma.distributionTrip.findMany.mockResolvedValue([{ id: 'trip-1', routeAreaId: 'area-1' }]);
    prisma.salesInvoice.findMany.mockResolvedValue([]);
    prisma.receiptVoucher.findMany.mockResolvedValue([]);
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-2',
      routeAreaId: 'area-2',
      deletedAt: null,
    });

    await expect(
      service.findOne('customer-2', {
        roles: ['SALES_REP'],
        operatorId: 'operator-1',
      }),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.customerBalance.findUnique).not.toHaveBeenCalled();
    expect(prisma.salesReturnVoucher.findMany).not.toHaveBeenCalled();
  });

  it('preserves non-Sales-Rep customer list behavior', async () => {
    const prisma = createPrismaMock();
    const service = new CustomersService(prisma as never);

    prisma.customer.findMany.mockResolvedValue([]);
    prisma.customer.count.mockResolvedValue(0);
    prisma.customerBalance.findMany.mockResolvedValue([]);

    await service.findAll({} as never, { roles: ['ADMIN'] });

    expect(prisma.distributionTrip.findMany).not.toHaveBeenCalled();
    expect(prisma.salesInvoice.findMany).not.toHaveBeenCalled();
    expect(prisma.receiptVoucher.findMany).not.toHaveBeenCalled();
    expect(prisma.customer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { deletedAt: null },
      }),
    );
  });
});
