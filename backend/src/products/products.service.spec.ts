import { NotFoundException } from '@nestjs/common';
import { ProductsService } from './products.service';

function createPrismaMock() {
  return {
    $transaction: jest.fn((calls: Array<Promise<unknown>>) => Promise.all(calls)),
    product: {
      count: jest.fn(),
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    unit: {
      create: jest.fn(),
      findFirst: jest.fn(),
    },
    productCategory: {
      create: jest.fn(),
      findFirst: jest.fn(),
    },
  };
}

function createProduct(overrides: Record<string, unknown> = {}) {
  return {
    id: 'product-1',
    code: 'P-001',
    name: 'Product 1',
    origin: null,
    barcode: null,
    productCategoryId: null,
    baseUnitId: 'unit-1',
    defaultPurchasePrice: '4.00',
    defaultSalePrice: '6.50',
    allowNegativeSale: false,
    isActive: true,
    notes: null,
    deletedAt: null,
    category: null,
    baseUnit: {
      id: 'unit-1',
      code: 'PCS',
      name: 'Piece',
      symbol: 'pcs',
      precisionScale: 2,
    },
    ...overrides,
  };
}

describe('ProductsService Sales Rep product references', () => {
  it('limits Sales Rep product list to active non-deleted products', async () => {
    const prisma = createPrismaMock();
    const service = new ProductsService(prisma as never, {} as never, {} as never);

    prisma.product.findMany.mockResolvedValue([]);
    prisma.product.count.mockResolvedValue(0);

    await service.findAll(
      {
        includeDeleted: true,
        isActive: false,
      } as never,
      {
        roles: ['SALES_REP'],
        operatorId: 'operator-1',
      },
    );

    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          deletedAt: null,
          isActive: true,
        },
      }),
    );
    expect(prisma.product.count).toHaveBeenCalledWith({
      where: {
        deletedAt: null,
        isActive: true,
      },
    });
  });

  it('returns base unit defaults needed for Sales Rep invoice line references', async () => {
    const prisma = createPrismaMock();
    const service = new ProductsService(prisma as never, {} as never, {} as never);

    prisma.product.findUnique.mockResolvedValue(createProduct());

    await expect(
      service.findOne('product-1', {
        roles: ['SALES_REP'],
        operatorId: 'operator-1',
      }),
    ).resolves.toMatchObject({
      id: 'product-1',
      baseUnitId: 'unit-1',
      baseUnitName: 'Piece',
      defaultSalesUnitId: 'unit-1',
      defaultSalesUnitName: 'Piece',
      defaultSalesUnitCode: 'PCS',
      defaultSalePrice: '6.50',
    });
  });

  it('does not expose inactive product detail to Sales Rep', async () => {
    const prisma = createPrismaMock();
    const service = new ProductsService(prisma as never, {} as never, {} as never);

    prisma.product.findUnique.mockResolvedValue(createProduct({ isActive: false }));

    await expect(
      service.findOne('product-1', {
        roles: ['SALES_REP'],
        operatorId: 'operator-1',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('preserves non-Sales-Rep product list behavior', async () => {
    const prisma = createPrismaMock();
    const service = new ProductsService(prisma as never, {} as never, {} as never);

    prisma.product.findMany.mockResolvedValue([]);
    prisma.product.count.mockResolvedValue(0);

    await service.findAll(
      {
        includeDeleted: true,
        isActive: false,
      } as never,
      { roles: ['ADMIN'] },
    );

    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isActive: false,
        },
      }),
    );
  });
});
