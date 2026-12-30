import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID, createHash, timingSafeEqual } from 'crypto';
import { Prisma, StockMovementType } from '@prisma/client';
import { PasswordService } from '../auth/password.service';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import { archiveUniqueIdentifier } from '../common/utils/archive-unique-identifier.util';
import { PostingService } from '../posting/posting.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { QueryProductsDto } from './dto/query-products.dto';
import { ImportProductsDto } from './dto/import-products.dto';
import { ProductsManagerBulkUpdateDto, QueryProductsManagerGridDto } from './dto/products-manager.dto';

export type ProductAccessContext = {
  roles?: string[];
  operatorId?: string | null;
};

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly postingService: PostingService,
    private readonly passwordService: PasswordService,
  ) {}

  async import(dto: ImportProductsDto) {
    const rows = parseCsv(dto.csvContent);

    if (rows.length === 0) {
      throw new ConflictException('The import file is empty.');
    }

    const unitCache = new Map<string, string>();
    const categoryCache = new Map<string, string>();
    const errors: Array<{ rowNumber: number; message: string }> = [];
    const existingCodes = await this.prisma.product.findMany({
      select: { code: true },
      orderBy: { createdAt: 'asc' },
    });
    let nextProductCode = buildNextProductCode(existingCodes.map((item) => item.code));

    let createdCount = 0;
    let updatedCount = 0;
    let createdUnits = 0;
    let createdCategories = 0;

    for (const row of rows) {
      const rowValues = row.values;
      const hasAnyValue = Object.values(rowValues).some((value) => value !== undefined && value !== '');

      if (!hasAnyValue) {
        continue;
      }

      try {
        const name = normalizeCell(rowValues.name);
        const purchasePrice = normalizeDecimalCell(rowValues.purchasePrice);

        if (!name || !purchasePrice) {
          throw new Error('Product name and purchase price are required.');
        }

        const baseUnitResult = await this.resolveImportedUnit(normalizeCell(rowValues.baseUnit), unitCache);
        createdUnits += baseUnitResult.created ? 1 : 0;

        const categoryResult = await this.resolveImportedCategory(
          normalizeCell(rowValues.category),
          categoryCache,
        );
        createdCategories += categoryResult.created ? 1 : 0;

        const existingByName = await this.prisma.product.findFirst({
          where: {
            name: {
              equals: name,
            },
          },
        });

        const barcode = normalizeNullableCell(rowValues.barcode);
        const origin = normalizeNullableCell(rowValues.origin);
        await this.ensureProductOrigin(origin);
        const notes = normalizeNullableCell(rowValues.notes);
        const allowNegativeSale = parseBooleanCell(rowValues.allowNegativeSale) ?? false;
        const isActive = parseBooleanCell(rowValues.isActive) ?? true;
        const defaultPurchasePrice = purchasePrice;
        const defaultSalePrice = normalizeDecimalCell(rowValues.salePrice);

        await this.ensureUniqueImportedValue('barcode', barcode, existingByName?.id);

        const productData: Prisma.ProductUncheckedCreateInput = {
          code: existingByName?.code ?? nextProductCode,
          name,
          origin,
          barcode,
          productCategoryId: categoryResult.id,
          baseUnitId: baseUnitResult.id,
          defaultPurchasePrice,
          defaultSalePrice,
          allowNegativeSale,
          isActive,
          notes,
          createdBy: dto.createdBy,
        };

        if (existingByName) {
          await this.prisma.product.update({
            where: { id: existingByName.id },
            data: {
              ...productData,
              updatedBy: dto.createdBy,
              deletedAt: null,
              deletedBy: null,
            },
          });
          updatedCount += 1;
        } else {
          await this.prisma.product.create({
            data: productData,
          });
          createdCount += 1;
          nextProductCode = buildNextProductCode([...existingCodes.map((item) => item.code), productData.code]);
          existingCodes.push({ code: productData.code });
        }
      } catch (error) {
        errors.push({
          rowNumber: row.rowNumber,
          message: error instanceof Error ? error.message : 'Unexpected import error.',
        });
      }
    }

    return {
      imported: createdCount,
      updated: updatedCount,
      failed: errors.length,
      createdUnits,
      createdCategories,
      totalRows: rows.length,
      errors,
    };
  }

  async authenticateManager(password: string) {
    await this.assertManagerPassword(password);
    return { success: true };
  }

  async findManagerGrid(managerPassword: string | undefined, query: QueryProductsManagerGridDto) {
    await this.assertManagerPassword(managerPassword);

    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.ProductWhereInput = {
      deletedAt: null,
      ...(query.search
        ? {
            OR: [
              { code: { contains: query.search } },
              { name: { contains: query.search } },
              { origin: { contains: query.search } },
              { barcode: { contains: query.search } },
              { category: { is: { name: { contains: query.search } } } },
            ],
          }
        : {}),
    };

    const selectedLocation = query.storageLocationId
      ? await this.prisma.storageLocation.findUnique({
          where: { id: query.storageLocationId },
          select: { id: true, name: true, code: true, deletedAt: true },
        })
      : null;

    if (query.storageLocationId && (!selectedLocation || selectedLocation.deletedAt)) {
      throw new NotFoundException('Storage location not found.');
    }

    const [products, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        skip,
        take,
        orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
        include: this.defaultInclude,
      }),
      this.prisma.product.count({ where }),
    ]);

    if (products.length === 0) {
      return {
        ...toPaginatedResult([], total, page, pageSize),
        context: {
          storageLocationId: query.storageLocationId ?? null,
          storageLocationName: selectedLocation
            ? [selectedLocation.name, selectedLocation.code].filter(Boolean).join(' - ')
            : 'All locations',
        },
      };
    }

    const productIds = products.map((item) => item.id);
    const qtyByProduct = new Map<string, number>();
    const updatedAtByProduct = new Map<string, Date>();

    if (query.storageLocationId) {
      const balances = await this.prisma.inventoryBalance.findMany({
        where: {
          storageLocationId: query.storageLocationId,
          productId: { in: productIds },
        },
      });

      for (const row of balances) {
        qtyByProduct.set(row.productId, Number(row.qtyOnHand ?? 0));
        updatedAtByProduct.set(row.productId, row.updatedAt);
      }
    } else {
      const groupedBalances = await this.prisma.inventoryBalance.groupBy({
        by: ['productId'],
        where: { productId: { in: productIds } },
        _sum: { qtyOnHand: true },
        _max: { updatedAt: true },
      });

      for (const row of groupedBalances) {
        qtyByProduct.set(row.productId, Number(row._sum.qtyOnHand ?? 0));
        if (row._max.updatedAt) {
          updatedAtByProduct.set(row.productId, row._max.updatedAt);
        }
      }
    }

    const data = products.map((product) => ({
      id: product.id,
      code: product.code,
      name: product.name,
      origin: product.origin,
      barcode: product.barcode,
      isActive: product.isActive,
      categoryName: product.category?.name ?? '-',
      baseUnitName: product.baseUnit?.name ?? '-',
      defaultPurchasePrice: Number(product.defaultPurchasePrice ?? 0),
      defaultSalePrice: Number(product.defaultSalePrice ?? 0),
      qtyOnHand: qtyByProduct.get(product.id) ?? 0,
      lastBalanceUpdateAt: updatedAtByProduct.get(product.id) ?? null,
    }));

    return {
      ...toPaginatedResult(data, total, page, pageSize),
      context: {
        storageLocationId: query.storageLocationId ?? null,
        storageLocationName: selectedLocation
          ? [selectedLocation.name, selectedLocation.code].filter(Boolean).join(' - ')
          : 'All locations',
      },
    };
  }

  async updateManagerGrid(
    managerPassword: string | undefined,
    dto: ProductsManagerBulkUpdateDto,
    actorId?: string,
  ) {
    await this.assertManagerPassword(managerPassword);

    if (dto.updates.length === 0) {
      throw new BadRequestException('No updates provided.');
    }

    const uniqueProductIds = Array.from(new Set(dto.updates.map((item) => item.productId)));
    const [products, storageLocation] = await Promise.all([
      this.prisma.product.findMany({
        where: {
          id: { in: uniqueProductIds },
          deletedAt: null,
        },
        select: {
          id: true,
          defaultPurchasePrice: true,
        },
      }),
      this.prisma.storageLocation.findUnique({
        where: { id: dto.storageLocationId },
        select: { id: true, deletedAt: true },
      }),
    ]);

    if (!storageLocation || storageLocation.deletedAt) {
      throw new NotFoundException('Storage location not found.');
    }

    if (products.length !== uniqueProductIds.length) {
      const existingIds = new Set(products.map((item) => item.id));
      const missingId = uniqueProductIds.find((productId) => !existingIds.has(productId));
      throw new NotFoundException(`Product not found: ${missingId}`);
    }

    const productMap = new Map(products.map((item) => [item.id, item]));
    const sourceDocumentId = randomUUID();
    const postingDate = new Date();
    let priceUpdates = 0;
    let quantityUpdates = 0;

    await this.prisma.$transaction(async (tx) => {
      const inventoryRows = await tx.inventoryBalance.findMany({
        where: {
          productId: { in: uniqueProductIds },
          storageLocationId: dto.storageLocationId,
        },
      });
      const qtyByProduct = new Map(
        inventoryRows.map((item) => [item.productId, Number(item.qtyOnHand ?? 0)]),
      );

      for (const row of dto.updates) {
        const product = productMap.get(row.productId);
        if (!product) {
          throw new NotFoundException(`Product not found: ${row.productId}`);
        }

        const productData: Prisma.ProductUpdateInput = {};
        let effectivePurchasePrice = Number(product.defaultPurchasePrice ?? 0);

        if (row.defaultPurchasePrice !== undefined) {
          const value = this.parseNonNegativeNumberString(row.defaultPurchasePrice, 'defaultPurchasePrice');
          productData.defaultPurchasePrice = value.toString();
          effectivePurchasePrice = value;
        }

        if (row.defaultSalePrice !== undefined) {
          const value = this.parseNonNegativeNumberString(row.defaultSalePrice, 'defaultSalePrice');
          productData.defaultSalePrice = value.toString();
        }

        if (Object.keys(productData).length > 0) {
          await tx.product.update({
            where: { id: row.productId },
            data: {
              ...productData,
              updatedBy: actorId,
            },
          });
          priceUpdates += 1;
        }

        if (row.qtyOnHand !== undefined) {
          const targetQty = this.parseNonNegativeNumberString(row.qtyOnHand, 'qtyOnHand');
          const currentQty = qtyByProduct.get(row.productId) ?? 0;
          const deltaQty = this.roundToScale(targetQty - currentQty, 6);

          if (deltaQty !== 0) {
            const absoluteQty = Math.abs(deltaQty);
            const movementType =
              deltaQty > 0 ? StockMovementType.ADJUSTMENT_IN : StockMovementType.ADJUSTMENT_OUT;
            const lineValue = this.roundToScale(absoluteQty * effectivePurchasePrice, 2);

            await tx.stockLedgerEntry.create({
              data: {
                postingDate,
                sourceDocumentType: 'ProductsManagerBulkUpdate',
                sourceDocumentId,
                sourceLineId: randomUUID(),
                productId: row.productId,
                storageLocationId: dto.storageLocationId,
                movementType,
                qtyIn: deltaQty > 0 ? absoluteQty : 0,
                qtyOut: deltaQty < 0 ? absoluteQty : 0,
                signedQty: deltaQty,
                unitCost: effectivePurchasePrice > 0 ? effectivePurchasePrice.toString() : null,
                lineValue: lineValue > 0 ? lineValue.toString() : null,
                createdBy: actorId,
              },
            });

            await this.postingService.updateInventoryBalance(
              tx as never,
              row.productId,
              dto.storageLocationId,
              deltaQty,
            );
            qtyByProduct.set(row.productId, targetQty);
            quantityUpdates += 1;
          }
        }
      }
    });

    return {
      success: true,
      summary: {
        productsUpdated: uniqueProductIds.length,
        priceUpdates,
        quantityUpdates,
      },
      sourceDocumentId,
    };
  }

  async create(dto: CreateProductDto) {
    await this.archiveDeletedProductIdentifiers(dto.code, dto.barcode);

    const existing = await this.prisma.product.findFirst({
      where: {
        deletedAt: null,
        OR: [
          { code: dto.code },
          ...(dto.barcode ? [{ barcode: dto.barcode }] : []),
        ],
      },
    });

    if (existing) {
      throw new ConflictException('Product code or barcode already exists.');
    }

    const baseUnitId = await this.resolveUnitIdFromInput(dto.baseUnitId);
    const productCategoryId = await this.resolveCategoryIdFromInput(dto.productCategoryId, dto.categoryName);
    const origin = normalizeNullableCell(dto.origin);
    await this.ensureProductOrigin(origin);

    const createdProduct = await this.prisma.product.create({
      data: {
        code: dto.code,
        name: dto.name,
        origin,
        barcode: dto.barcode,
        productCategoryId,
        baseUnitId,
        defaultPurchasePrice: dto.defaultPurchasePrice,
        defaultSalePrice: dto.defaultSalePrice,
        allowNegativeSale: dto.allowNegativeSale ?? false,
        isActive: dto.isActive ?? true,
        notes: dto.notes,
        createdBy: dto.createdBy,
      },
      include: this.defaultInclude,
    });

    return this.mapProductResponse(createdProduct);
  }

  async findAll(query: QueryProductsDto, access?: ProductAccessContext) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const isSalesRepAccess = this.isSalesRepAccess(access);
    const where: Prisma.ProductWhereInput = {
      ...(isSalesRepAccess || !query.includeDeleted ? { deletedAt: null } : {}),
      ...(isSalesRepAccess ? { isActive: true } : query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.productCategoryId ? { productCategoryId: query.productCategoryId } : {}),
      ...(query.baseUnitId ? { baseUnitId: query.baseUnitId } : {}),
      ...(query.categoryName
        ? {
            category: {
              is: {
                deletedAt: null,
                name: { contains: query.categoryName },
              },
            },
          }
        : {}),
      ...(query.origin ? { origin: { contains: query.origin } } : {}),
      ...(query.search
        ? {
            OR: [
              { code: { contains: query.search } },
              { name: { contains: query.search } },
              { origin: { contains: query.search } },
              { barcode: { contains: query.search } },
              { category: { is: { name: { contains: query.search } } } },
            ],
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: this.defaultInclude,
      }),
      this.prisma.product.count({ where }),
    ]);

    return toPaginatedResult(data.map((product) => this.mapProductResponse(product)), total, page, pageSize);
  }

  async findOne(id: string, access?: ProductAccessContext) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: this.defaultInclude,
    });

    if (!product || product.deletedAt || (this.isSalesRepAccess(access) && !product.isActive)) {
      throw new NotFoundException('Product not found.');
    }

    return this.mapProductResponse(product);
  }

  async update(id: string, dto: UpdateProductDto) {
    await this.findOne(id);
    const productCategoryId = await this.resolveCategoryIdFromInput(dto.productCategoryId, dto.categoryName);
    const baseUnitId =
      dto.baseUnitId === undefined ? undefined : await this.resolveUnitIdFromInput(dto.baseUnitId);
    const origin = dto.origin === undefined ? undefined : normalizeNullableCell(dto.origin);
    await this.ensureProductOrigin(origin);

    const updatedProduct = await this.prisma.product.update({
      where: { id },
      data: {
        code: dto.code,
        name: dto.name,
        origin,
        barcode: dto.barcode,
        productCategoryId,
        baseUnitId,
        defaultPurchasePrice: dto.defaultPurchasePrice,
        defaultSalePrice: dto.defaultSalePrice,
        allowNegativeSale: dto.allowNegativeSale,
        isActive: dto.isActive,
        notes: dto.notes,
        updatedBy: dto.updatedBy,
      },
      include: this.defaultInclude,
    });

    return this.mapProductResponse(updatedProduct);
  }

  async remove(id: string) {
    const product = await this.findOne(id);
    const deletedAt = new Date();

    return this.prisma.product.update({
      where: { id },
      data: {
        code: archiveUniqueIdentifier(product.code, 50),
        barcode: product.barcode ? archiveUniqueIdentifier(product.barcode, 100) : null,
        deletedAt,
      },
    });
  }

  async findCategories(query: { page?: number; pageSize?: number; search?: string; includeDeleted?: boolean }) {
    const normalizedQuery = normalizePaginationQuery(query);
    const { page, pageSize, skip, take } = buildPagination(normalizedQuery);
    const where: Prisma.ProductCategoryWhereInput = {
      ...(normalizedQuery.includeDeleted ? {} : { deletedAt: null }),
      ...(normalizedQuery.search
        ? {
            OR: [
              { code: { contains: normalizedQuery.search } },
              { name: { contains: normalizedQuery.search } },
            ],
          }
        : {}),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.productCategory.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      this.prisma.productCategory.count({ where }),
    ]);

    return toPaginatedResult(data, total, page, pageSize);
  }

  async findCategory(id: string) {
    const category = await this.prisma.productCategory.findUnique({ where: { id } });
    if (!category || category.deletedAt) {
      throw new NotFoundException('Product category not found.');
    }

    return category;
  }

  async createCategory(dto: { code?: string; name?: string; notes?: string; isActive?: boolean }) {
    const normalizedName = normalizeCell(dto.name);
    const normalizedCode = normalizeCell(dto.code) ?? normalizedName;
    if (!normalizedName || !normalizedCode) {
      throw new BadRequestException('Category name is required.');
    }

    await this.archiveDeletedCategoryIdentifiers(normalizedCode, normalizedName);
    const existing = await this.prisma.productCategory.findFirst({
      where: {
        deletedAt: null,
        OR: [{ code: normalizedCode }, { name: normalizedName }],
      },
    });
    if (existing) {
      throw new ConflictException('Product category code or name already exists.');
    }

    return this.prisma.productCategory.create({
      data: {
        code: normalizedCode,
        name: normalizedName,
        notes: normalizeNullableCell(dto.notes),
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updateCategory(
    id: string,
    dto: { code?: string; name?: string; notes?: string; isActive?: boolean },
  ) {
    const normalizedName = normalizeCell(dto.name);
    if (!normalizedName) {
      throw new BadRequestException('Category name is required.');
    }
    const normalizedCode = normalizeCell(dto.code);

    const category = await this.prisma.productCategory.findUnique({ where: { id } });
    if (!category || category.deletedAt) {
      throw new NotFoundException('Product category not found.');
    }

    const existing = await this.prisma.productCategory.findFirst({
      where: {
        deletedAt: null,
        OR: [
          ...(normalizedCode ? [{ code: normalizedCode }] : []),
          { name: normalizedName },
        ],
        NOT: { id },
      },
    });

    if (existing) {
      throw new ConflictException('Product category code or name already exists.');
    }

    return this.prisma.productCategory.update({
      where: { id },
      data: {
        ...(normalizedCode ? { code: normalizedCode } : {}),
        name: normalizedName,
        notes: dto.notes === undefined ? undefined : normalizeNullableCell(dto.notes),
        isActive: dto.isActive,
      },
    });
  }

  async removeCategory(id: string) {
    const category = await this.prisma.productCategory.findUnique({ where: { id } });
    if (!category || category.deletedAt) {
      throw new NotFoundException('Product category not found.');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.product.updateMany({
        where: { productCategoryId: id, deletedAt: null },
        data: { productCategoryId: null },
      });

      return tx.productCategory.update({
        where: { id },
        data: {
          code: archiveUniqueIdentifier(category.code, 50),
          deletedAt: new Date(),
        },
      });
    });
  }

  async findOrigins(query: { page?: number; pageSize?: number; search?: string; includeDeleted?: boolean }) {
    await this.syncProductOriginsFromProducts();
    const normalizedQuery = normalizePaginationQuery(query);
    const { page, pageSize, skip, take } = buildPagination(normalizedQuery);
    const where: Prisma.ProductOriginWhereInput = {
      ...(normalizedQuery.includeDeleted ? {} : { deletedAt: null }),
      ...(normalizedQuery.search
        ? {
            OR: [
              { code: { contains: normalizedQuery.search } },
              { name: { contains: normalizedQuery.search } },
            ],
          }
        : {}),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.productOrigin.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      this.prisma.productOrigin.count({ where }),
    ]);

    return toPaginatedResult(data, total, page, pageSize);
  }

  async findOrigin(id: string) {
    const origin = await this.prisma.productOrigin.findUnique({ where: { id } });
    if (!origin || origin.deletedAt) {
      throw new NotFoundException('Product origin not found.');
    }

    return origin;
  }

  async createOrigin(dto: { code?: string; name?: string; notes?: string; isActive?: boolean }) {
    const normalizedName = normalizeCell(dto.name);
    const normalizedCode = normalizeCell(dto.code) ?? normalizedName;
    if (!normalizedName || !normalizedCode) {
      throw new BadRequestException('Origin name is required.');
    }

    await this.archiveDeletedOriginIdentifiers(normalizedCode, normalizedName);
    const existing = await this.prisma.productOrigin.findFirst({
      where: {
        deletedAt: null,
        OR: [{ code: normalizedCode }, { name: normalizedName }],
      },
    });
    if (existing) {
      throw new ConflictException('Product origin code or name already exists.');
    }

    return this.prisma.productOrigin.create({
      data: {
        code: normalizedCode,
        name: normalizedName,
        notes: normalizeNullableCell(dto.notes),
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updateOrigin(
    id: string,
    dto: { code?: string; name?: string; notes?: string; isActive?: boolean },
  ) {
    const normalizedName = normalizeCell(dto.name);
    if (!normalizedName) {
      throw new BadRequestException('Origin name is required.');
    }
    const normalizedCode = normalizeCell(dto.code);
    const origin = await this.prisma.productOrigin.findUnique({ where: { id } });
    if (!origin || origin.deletedAt) {
      throw new NotFoundException('Product origin not found.');
    }

    const existing = await this.prisma.productOrigin.findFirst({
      where: {
        deletedAt: null,
        OR: [
          ...(normalizedCode ? [{ code: normalizedCode }] : []),
          { name: normalizedName },
        ],
        NOT: { id },
      },
    });
    if (existing) {
      throw new ConflictException('Product origin code or name already exists.');
    }

    const updated = await this.prisma.productOrigin.update({
      where: { id },
      data: {
        ...(normalizedCode ? { code: normalizedCode } : {}),
        name: normalizedName,
        notes: dto.notes === undefined ? undefined : normalizeNullableCell(dto.notes),
        isActive: dto.isActive,
      },
    });

    if (origin.name !== normalizedName) {
      await this.prisma.product.updateMany({
        where: { deletedAt: null, origin: origin.name },
        data: { origin: normalizedName },
      });
    }

    return updated;
  }

  async removeOrigin(id: string) {
    const origin = await this.prisma.productOrigin.findUnique({ where: { id } });
    if (!origin || origin.deletedAt) {
      throw new NotFoundException('Product origin not found.');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.product.updateMany({
        where: { deletedAt: null, origin: origin.name },
        data: { origin: null },
      });

      return tx.productOrigin.update({
        where: { id },
        data: {
          code: archiveUniqueIdentifier(origin.code, 50),
          name: archiveUniqueIdentifier(origin.name, 150),
          deletedAt: new Date(),
        },
      });
    });
  }

  private async ensureDefaultUnit() {
    const existingUnit = await this.prisma.unit.findFirst({
      where: {
        OR: [{ code: 'PCS' }, { name: 'Piece' }],
      },
    });

    if (existingUnit) {
      return existingUnit.id;
    }

    const unit = await this.prisma.unit.create({
      data: {
        code: 'PCS',
        name: 'Piece',
        symbol: 'pcs',
        precisionScale: 2,
        isActive: true,
      },
    });

    return unit.id;
  }

  private async resolveCategoryIdFromInput(productCategoryId?: string, categoryName?: string) {
    if (productCategoryId) {
      return productCategoryId;
    }

    const normalizedCategoryName = normalizeCell(categoryName);
    if (!normalizedCategoryName) {
      return undefined;
    }

    const category = await this.resolveImportedCategory(normalizedCategoryName, new Map());
    return category.id ?? undefined;
  }

  private async ensureProductOrigin(value: string | null | undefined) {
    const normalizedValue = normalizeCell(value ?? undefined);
    if (!normalizedValue) {
      return;
    }

    const existing = await this.prisma.productOrigin.findFirst({
      where: {
        deletedAt: null,
        OR: [{ code: normalizedValue }, { name: normalizedValue }],
      },
    });
    if (existing) {
      return;
    }

    await this.archiveDeletedOriginIdentifiers(normalizedValue, normalizedValue);
    await this.prisma.productOrigin.create({
      data: {
        code: normalizedValue,
        name: normalizedValue,
        isActive: true,
      },
    });
  }

  private async resolveUnitIdFromInput(baseUnitId?: string) {
    const normalizedUnitInput = normalizeCell(baseUnitId);
    if (!normalizedUnitInput) {
      return this.ensureDefaultUnit();
    }

    if (isUuidString(normalizedUnitInput)) {
      const existingUnit = await this.prisma.unit.findUnique({
        where: { id: normalizedUnitInput },
        select: { id: true, deletedAt: true },
      });

      if (!existingUnit || existingUnit.deletedAt) {
        throw new NotFoundException('Unit not found.');
      }

      return existingUnit.id;
    }

    const unit = await this.resolveImportedUnit(normalizedUnitInput, new Map());
    return unit.id;
  }

  private async resolveImportedUnit(rawValue: string | undefined, cache: Map<string, string>) {
    const normalizedValue = normalizeCell(rawValue);

    if (!normalizedValue) {
      return {
        id: await this.ensureDefaultUnit(),
        created: false,
      };
    }

    const cacheKey = normalizedValue.toLowerCase();
    const cached = cache.get(cacheKey);
    if (cached) {
      return { id: cached, created: false };
    }

    const existing = await this.prisma.unit.findFirst({
      where: {
        deletedAt: null,
        OR: [
          { code: { equals: normalizedValue } },
          { name: { equals: normalizedValue } },
        ],
      },
    });

    if (existing) {
      cache.set(cacheKey, existing.id);
      return { id: existing.id, created: false };
    }

    const created = await this.prisma.unit.create({
      data: {
        code: normalizedValue,
        name: normalizedValue,
        symbol: normalizedValue,
        precisionScale: 2,
        isActive: true,
      },
    });

    cache.set(cacheKey, created.id);
    return { id: created.id, created: true };
  }

  private async resolveImportedCategory(rawValue: string | undefined, cache: Map<string, string>) {
    const normalizedValue = normalizeCell(rawValue);

    if (!normalizedValue) {
      return { id: null as string | null, created: false };
    }

    const cacheKey = normalizedValue.toLowerCase();
    const cached = cache.get(cacheKey);
    if (cached) {
      return { id: cached, created: false };
    }

    const existing = await this.prisma.productCategory.findFirst({
      where: {
        deletedAt: null,
        OR: [
          { code: { equals: normalizedValue } },
          { name: { equals: normalizedValue } },
        ],
      },
    });

    if (existing) {
      cache.set(cacheKey, existing.id);
      return { id: existing.id, created: false };
    }

    const created = await this.prisma.productCategory.create({
      data: {
        code: normalizedValue,
        name: normalizedValue,
        isActive: true,
      },
    });

    cache.set(cacheKey, created.id);
    return { id: created.id, created: true };
  }

  private async ensureUniqueImportedValue(field: 'barcode', value: string | null, currentId?: string) {
    if (!value) {
      return;
    }

    const existing = await this.prisma.product.findFirst({
      where: {
        [field]: value,
      },
    });

    if (existing && existing.id !== currentId) {
      throw new Error(`${field.toUpperCase()} is already used by another product.`);
    }
  }

  private async archiveDeletedProductIdentifiers(code: string, barcode?: string | null) {
    const normalizedCode = normalizeCell(code);
    const normalizedBarcode = normalizeCell(barcode ?? undefined);
    if (!normalizedCode && !normalizedBarcode) {
      return;
    }

    const deletedMatches = await this.prisma.product.findMany({
      where: {
        deletedAt: { not: null },
        OR: [
          ...(normalizedCode ? [{ code: normalizedCode }] : []),
          ...(normalizedBarcode ? [{ barcode: normalizedBarcode }] : []),
        ],
      },
      select: { id: true, code: true, barcode: true },
    });

    for (const item of deletedMatches) {
      await this.prisma.product.update({
        where: { id: item.id },
        data: {
          code: archiveUniqueIdentifier(item.code, 50),
          barcode: item.barcode ? archiveUniqueIdentifier(item.barcode, 100) : null,
        },
      });
    }
  }

  private async archiveDeletedCategoryIdentifiers(code: string, name: string) {
    const deletedMatches = await this.prisma.productCategory.findMany({
      where: {
        deletedAt: { not: null },
        OR: [{ code }, { name }],
      },
      select: { id: true, code: true },
    });

    for (const item of deletedMatches) {
      await this.prisma.productCategory.update({
        where: { id: item.id },
        data: { code: archiveUniqueIdentifier(item.code, 50) },
      });
    }
  }

  private async archiveDeletedOriginIdentifiers(code: string, name: string) {
    const deletedMatches = await this.prisma.productOrigin.findMany({
      where: {
        deletedAt: { not: null },
        OR: [{ code }, { name }],
      },
      select: { id: true, code: true, name: true },
    });

    for (const item of deletedMatches) {
      await this.prisma.productOrigin.update({
        where: { id: item.id },
        data: {
          code: archiveUniqueIdentifier(item.code, 50),
          name: archiveUniqueIdentifier(item.name, 150),
        },
      });
    }
  }

  private async syncProductOriginsFromProducts() {
    const originRows = await this.prisma.$queryRaw<Array<{ origin: string }>>`
      SELECT DISTINCT TRIM(origin) AS origin
      FROM products
      WHERE deleted_at IS NULL
        AND origin IS NOT NULL
        AND TRIM(origin) <> ''
    `;

    for (const row of originRows) {
      const origin = normalizeCell(row.origin);
      if (!origin) {
        continue;
      }

      await this.ensureProductOrigin(origin);
    }
  }

  private async assertManagerPassword(inputPassword: string | undefined) {
    const configuredPassword = await this.getManagerPasswordConfig();

    if (!configuredPassword.passwordHash && !configuredPassword.legacyPassword) {
      throw new BadRequestException('لم يتم تعيين كلمة سر شاشة إدارة المواد بعد. حدّدها من الإعدادات الرئيسية أولًا.');
    }

    if (!inputPassword) {
      throw new BadRequestException('كلمة سر شاشة إدارة المواد غير صحيحة.');
    }

    if (configuredPassword.passwordHash) {
      const matches = await this.passwordService.compare(inputPassword, configuredPassword.passwordHash);
      if (!matches) {
        throw new BadRequestException('كلمة سر شاشة إدارة المواد غير صحيحة.');
      }

      return;
    }

    if (!safePasswordCompare(inputPassword, configuredPassword.legacyPassword)) {
      throw new BadRequestException('كلمة سر شاشة إدارة المواد غير صحيحة.');
    }
  }

  private async getManagerPasswordConfig() {
    const settings = await this.prisma.appSetting.findUnique({
      where: { singletonKey: 'default' },
      select: { productsManagerPasswordHash: true },
    });

    return {
      passwordHash: settings?.productsManagerPasswordHash?.trim() ?? '',
      legacyPassword: process.env.PRODUCT_MANAGER_PASSWORD?.trim() || process.env.PRODUCTS_MANAGER_PASSWORD?.trim() || '',
    };
  }

  private parseNonNegativeNumberString(value: string, fieldName: string) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      throw new BadRequestException(`Invalid numeric value for ${fieldName}.`);
    }

    if (parsed < 0) {
      throw new BadRequestException(`${fieldName} cannot be negative.`);
    }

    return this.roundToScale(parsed, 6);
  }

  private roundToScale(value: number, scale: number) {
    const factor = 10 ** scale;
    return Math.round(value * factor) / factor;
  }

  private mapProductResponse<
    T extends {
      id: string;
      baseUnitId: string;
      category: { name: string } | null;
      baseUnit: { id: string; code: string; name: string; symbol?: string | null; precisionScale?: number } | null;
    },
  >(product: T) {
    return {
      ...product,
      categoryName: product.category?.name ?? null,
      baseUnitName: product.baseUnit?.name ?? null,
      defaultSalesUnitId: product.baseUnitId,
      defaultSalesUnitName: product.baseUnit?.name ?? null,
      defaultSalesUnitCode: product.baseUnit?.code ?? null,
    };
  }

  private readonly defaultInclude = {
    category: true,
    baseUnit: true,
  } satisfies Prisma.ProductInclude;

  private isSalesRepAccess(access?: ProductAccessContext) {
    const roles = access?.roles?.map((role) => role.trim().toUpperCase()) ?? [];
    return roles.includes('SALES_REP');
  }
}

function safePasswordCompare(input: string, expected: string) {
  const inputHash = createHash('sha256').update(input).digest();
  const expectedHash = createHash('sha256').update(expected).digest();
  return timingSafeEqual(inputHash, expectedHash);
}

const importHeaderAliases: Record<string, string[]> = {
  code: ['code', 'productcode', 'الكود', 'كود'],
  name: [
    'name',
    'productname',
    'materialname',
    'اسم',
    'اسم_المادة',
    'اسمالمادة',
    'المادة',
    'اسمالصنف',
    'الصنف',
    'اسم_الصنف',
  ],
  barcode: ['barcode', 'باركود'],
  baseUnit: ['baseunit', 'base_unit', 'unit', 'الوحدة', 'الوحدةالاساسية', 'الوحدة_الاساسية'],
  category: [
    'category',
    'productcategory',
    'materialcategory',
    'categoryname',
    'الفئة',
    'التصنيف',
    'فئة',
    'صنف',
    'صنفالمادة',
    'صنف_المادة',
  ],
  origin: [
    'origin',
    'countryoforigin',
    'country_origin',
    'materialorigin',
    'المنشأ',
    'المنشا',
    'منشأ',
    'منشا',
  ],
  salePrice: ['saleprice', 'sale_price', 'defaultsaleprice', 'سعرالبيع', 'سعر_البيع'],
  purchasePrice: [
    'purchaseprice',
    'purchase_price',
    'defaultpurchaseprice',
    'سعرالشراء',
    'سعر_الشراء',
  ],
  isActive: ['isactive', 'is_active', 'active', 'نشط', 'فعال'],
  notes: ['notes', 'ملاحظات'],
  allowNegativeSale: ['allownegativesale', 'allow_negative_sale', 'يسمحبالسالب', 'يسمح_بالسالب'],
};

function parseCsv(content: string) {
  const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(normalized);
  const rows: string[][] = [];
  let currentCell = '';
  let currentRow: string[] = [];
  let insideQuotes = false;

  for (let index = 0; index < normalized.length; index += 1) {
    const char = normalized[index];
    const nextChar = normalized[index + 1];

    if (char === '"') {
      if (insideQuotes && nextChar === '"') {
        currentCell += '"';
        index += 1;
      } else {
        insideQuotes = !insideQuotes;
      }
      continue;
    }

    if (char === delimiter && !insideQuotes) {
      currentRow.push(currentCell);
      currentCell = '';
      continue;
    }

    if (char === '\n' && !insideQuotes) {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      continue;
    }

    currentCell += char;
  }

  currentRow.push(currentCell);
  rows.push(currentRow);

  const nonEmptyRows = rows.filter((row) => row.some((cell) => cell.trim() !== ''));
  if (nonEmptyRows.length === 0) {
    return [];
  }

  const headerMap = nonEmptyRows[0].map((header) => normalizeImportHeader(header));
  const hasRecognizedHeader = headerMap.some(Boolean);

  if (hasRecognizedHeader) {
    return nonEmptyRows.slice(1).map((row, index) => {
      const record: Record<string, string | undefined> = {};
      headerMap.forEach((header, cellIndex) => {
        if (!header) {
          return;
        }

        record[header] = row[cellIndex]?.trim();
      });

      return {
        rowNumber: index + 2,
        values: record,
      };
    });
  }

  return nonEmptyRows.map((row, index) => ({
    rowNumber: index + 1,
    values: mapPositionalImportRow(row),
  }));
}

function detectDelimiter(content: string) {
  const firstLine = content.split('\n')[0] ?? '';
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  const semicolonCount = (firstLine.match(/;/g) ?? []).length;
  return semicolonCount > commaCount ? ';' : ',';
}

function normalizeImportHeader(header: string) {
  const normalized = header
    .trim()
    .toLowerCase()
    .replace(/\uFEFF/g, '')
    .replace(/[\s_-]+/g, '')
    .replace(/[أإآ]/g, 'ا');

  const matchedEntry = Object.entries(importHeaderAliases).find(([, aliases]) =>
    aliases.some((alias) => alias.toLowerCase().replace(/[\s_-]+/g, '').replace(/[أإآ]/g, 'ا') === normalized),
  );

  return matchedEntry?.[0];
}

function mapPositionalImportRow(row: string[]): Record<string, string | undefined> {
  const nonEmptyValues = row.map((cell) => cell?.trim() ?? '').filter((cell) => cell.length > 0);

  if (nonEmptyValues.length === 2) {
    const [firstCell, secondCell] = nonEmptyValues;
    const firstIsNumeric = isNumericCell(firstCell);
    const secondIsNumeric = isNumericCell(secondCell);

    if (!firstIsNumeric && secondIsNumeric) {
      return {
        name: firstCell,
        purchasePrice: secondCell,
      };
    }

    if (firstIsNumeric && !secondIsNumeric) {
      return {
        name: secondCell,
        purchasePrice: firstCell,
      };
    }
  }

  return {
    name: row[0]?.trim(),
    purchasePrice: row[1]?.trim(),
    category: row[2]?.trim(),
    origin: row[3]?.trim(),
    salePrice: row[4]?.trim(),
    notes: row[5]?.trim(),
  };
}

function normalizeCell(value: string | undefined) {
  const normalized = value?.trim();
  return normalized ? normalized : undefined;
}

function normalizeNullableCell(value: string | undefined) {
  const normalized = normalizeCell(value);
  return normalized ?? null;
}

function normalizeDecimalCell(value: string | undefined) {
  const normalized = normalizeCell(value);
  if (!normalized) {
    return null;
  }

  const englishDigits = normalized.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
  const prepared = englishDigits.replace(/,/g, '.');
  const parsed = Number(prepared);

  if (Number.isNaN(parsed)) {
    throw new Error(`Invalid numeric value "${value}".`);
  }

  return parsed.toString();
}

function isNumericCell(value: string | undefined) {
  const normalized = normalizeCell(value);
  if (!normalized) {
    return false;
  }

  const englishDigits = normalized.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
  const prepared = englishDigits.replace(/,/g, '.');
  return !Number.isNaN(Number(prepared));
}

function parseBooleanCell(value: string | undefined) {
  const normalized = normalizeCell(value)?.toLowerCase();
  if (!normalized) {
    return undefined;
  }

  if (['true', '1', 'yes', 'y', 'active', 'نعم', 'نشط', 'فعال'].includes(normalized)) {
    return true;
  }

  if (['false', '0', 'no', 'n', 'inactive', 'لا', 'غيرنشط', 'معطل'].includes(normalized)) {
    return false;
  }

  return undefined;
}

function isUuidString(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function normalizePaginationQuery(query: {
  page?: number | string;
  pageSize?: number | string;
  search?: string;
  includeDeleted?: boolean | string;
}) {
  const page = Number(query.page ?? 1);
  const pageSize = Number(query.pageSize ?? 20);

  return {
    ...query,
    page: Number.isFinite(page) && page > 0 ? page : 1,
    pageSize: Number.isFinite(pageSize) && pageSize > 0 ? pageSize : 20,
    includeDeleted: query.includeDeleted === true || query.includeDeleted === 'true',
  };
}

function buildNextProductCode(existingCodes: string[]) {
  const matchingCodes = existingCodes
    .map((code) => code.match(/^PRD-(\d+)$/i))
    .filter((match): match is RegExpMatchArray => Boolean(match))
    .map((match) => Number(match[1]));

  const maxValue = matchingCodes.length > 0 ? Math.max(...matchingCodes) : 0;
  return `PRD-${String(maxValue + 1).padStart(3, '0')}`;
}
