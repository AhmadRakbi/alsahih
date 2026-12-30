import { NotFoundException } from '@nestjs/common';
import { DistributionTripsService } from './distribution-trips.service';

function createPrismaMock() {
  return {
    $transaction: jest.fn((calls: Array<Promise<unknown>>) => Promise.all(calls)),
    distributionTrip: {
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
    },
    vehicle: {
      findMany: jest.fn(),
    },
    operator: {
      findMany: jest.fn(),
    },
  };
}

describe('DistributionTripsService Sales Rep scoping', () => {
  it('scopes trip list to the logged-in Sales Rep operator id', async () => {
    const prisma = createPrismaMock();
    const service = new DistributionTripsService(prisma as never);

    prisma.distributionTrip.findMany.mockResolvedValue([]);
    prisma.distributionTrip.count.mockResolvedValue(0);

    await service.findAll({} as never, {
      roles: ['SALES_REP'],
      operatorId: 'operator-1',
    });

    expect(prisma.distributionTrip.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          salesRepId: 'operator-1',
        }),
      }),
    );
    expect(prisma.distributionTrip.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        salesRepId: 'operator-1',
      }),
    });
  });

  it('returns an empty list for Sales Rep users without an operator link', async () => {
    const prisma = createPrismaMock();
    const service = new DistributionTripsService(prisma as never);

    const result = await service.findAll({} as never, {
      roles: ['SALES_REP'],
      operatorId: null,
    });

    expect(result.data).toEqual([]);
    expect(result.meta.total).toBe(0);
    expect(prisma.distributionTrip.findMany).not.toHaveBeenCalled();
  });

  it('requires matching salesRepId for Sales Rep trip detail', async () => {
    const prisma = createPrismaMock();
    const service = new DistributionTripsService(prisma as never);

    prisma.distributionTrip.findFirst.mockResolvedValue({
      id: 'trip-1',
      salesRepId: 'operator-1',
      deletedAt: null,
    });

    await expect(
      service.findOne('trip-1', {
        roles: ['SALES_REP'],
        operatorId: 'operator-1',
      }),
    ).resolves.toMatchObject({ id: 'trip-1' });

    expect(prisma.distributionTrip.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'trip-1',
        salesRepId: 'operator-1',
      },
    });
  });

  it('does not add Sales Rep scoping for non-Sales-Rep roles', async () => {
    const prisma = createPrismaMock();
    const service = new DistributionTripsService(prisma as never);

    prisma.distributionTrip.findFirst.mockResolvedValue({
      id: 'trip-1',
      salesRepId: 'operator-1',
      deletedAt: null,
    });

    await service.findOne('trip-1', { roles: ['ADMIN'] });

    expect(prisma.distributionTrip.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'trip-1',
      },
    });
  });

  it('does not expose trip detail for Sales Rep users without an operator link', async () => {
    const prisma = createPrismaMock();
    const service = new DistributionTripsService(prisma as never);

    await expect(service.findOne('trip-1', { roles: ['SALES_REP'] })).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.distributionTrip.findFirst).not.toHaveBeenCalled();
  });
});
