import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'crypto';
import { DocumentStatus, Prisma, StockMovementType, TripStatus } from '@prisma/client';
import { PasswordService } from '../auth/password.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReportQueryDto, UpdateQuantityAlertThresholdDto } from './reports.dto';

const DEFAULT_LOW_STOCK_ALERT_THRESHOLD = 10;
const DEFAULT_HIGH_STOCK_ALERT_THRESHOLD = 1000;

type DateRange = {
  from?: Date;
  to?: Date;
};

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
  ) {}

  async inventoryBalances(query: ReportQueryDto) {
    const filteredProductIds = await this.resolveScopedProductIds(query);
    if (filteredProductIds && filteredProductIds.length === 0) {
      return {
        data: [],
        totals: {
          qtyOnHand: 0,
          inventoryValue: 0,
        },
      };
    }

    const rows = await this.prisma.inventoryBalance.findMany({
      where: {
        ...(filteredProductIds ? { productId: { in: filteredProductIds } } : {}),
        ...(query.storageLocationId ? { storageLocationId: query.storageLocationId } : {}),
      },
      orderBy: { updatedAt: 'desc' },
    });

    const [products, locations] = await Promise.all([
      this.prisma.product.findMany({
        where: { id: { in: rows.map((row) => row.productId) } },
        include: {
          category: {
            select: { name: true },
          },
        },
      }),
      this.prisma.storageLocation.findMany({
        where: { id: { in: rows.map((row) => row.storageLocationId) } },
      }),
    ]);

    const latestCostEntries = await this.prisma.stockLedgerEntry.findMany({
      where: {
        productId: { in: rows.map((row) => row.productId) },
        storageLocationId: { in: rows.map((row) => row.storageLocationId) },
        entryStatus: 'POSTED',
        unitCost: { not: null },
      },
      orderBy: [{ postedAt: 'desc' }, { createdAt: 'desc' }],
    });

    const productMap = new Map(
      products.map((item) => [
        item.id,
        {
          name: item.name,
          categoryName: item.category?.name ?? null,
          origin: item.origin ?? null,
          defaultPurchasePrice: Number(item.defaultPurchasePrice ?? 0),
        },
      ]),
    );
    const locationMap = new Map(locations.map((item) => [item.id, item.name]));
    const latestCostMap = new Map<string, number>();

    for (const entry of latestCostEntries) {
      const key = `${entry.productId}:${entry.storageLocationId}`;
      if (!latestCostMap.has(key)) {
        latestCostMap.set(key, Number(entry.unitCost ?? 0));
      }
    }

    const data = rows
      .map((row) => {
        const unitCost =
          latestCostMap.get(`${row.productId}:${row.storageLocationId}`) ??
          productMap.get(row.productId)?.defaultPurchasePrice ??
          0;
        const qtyOnHand = Number(row.qtyOnHand ?? 0);
        const productMeta = productMap.get(row.productId);

        return {
          ...row,
          productName: productMeta?.name ?? row.productId,
          productCategoryName: productMeta?.categoryName ?? null,
          productOrigin: productMeta?.origin ?? null,
          locationName: locationMap.get(row.storageLocationId) ?? row.storageLocationId,
          unitCost,
          inventoryValue: qtyOnHand * unitCost,
        };
      })
      .filter((row) =>
        query.search
          ? `${row.productName} ${row.productCategoryName ?? ''} ${row.productOrigin ?? ''} ${row.locationName}`
              .toLowerCase()
              .includes(query.search.toLowerCase())
          : true,
      );

    return {
      data,
      totals: {
        qtyOnHand: data.reduce((sum, row) => sum + Number(row.qtyOnHand ?? 0), 0),
        inventoryValue: data.reduce((sum, row) => sum + Number(row.inventoryValue ?? 0), 0),
      },
    };
  }

  async quantityAlerts(query: ReportQueryDto) {
    const filteredProductIds = await this.resolveScopedProductIds(query);

    const settings = await this.prisma.appSetting.findUnique({
      where: { singletonKey: 'default' },
      select: {
        lowStockAlertThreshold: true,
        highStockAlertThreshold: true,
      },
    });

    const lowThreshold = Math.max(0, Number(settings?.lowStockAlertThreshold ?? DEFAULT_LOW_STOCK_ALERT_THRESHOLD));
    const highThreshold = Math.max(
      lowThreshold + 1,
      Number(settings?.highStockAlertThreshold ?? DEFAULT_HIGH_STOCK_ALERT_THRESHOLD),
    );

    if (filteredProductIds && filteredProductIds.length === 0) {
      return {
        data: [],
        totals: {
          lowThreshold,
          highThreshold,
          totalAlerts: 0,
          lowCount: 0,
          highCount: 0,
        },
      };
    }

    const rows = await this.prisma.inventoryBalance.findMany({
      where: {
        ...(filteredProductIds ? { productId: { in: filteredProductIds } } : {}),
        ...(query.storageLocationId ? { storageLocationId: query.storageLocationId } : {}),
      },
      orderBy: { updatedAt: 'desc' },
    });

    const [products, locations] = await Promise.all([
      this.prisma.product.findMany({
        where: { id: { in: rows.map((row) => row.productId) } },
        include: {
          category: {
            select: { name: true },
          },
        },
      }),
      this.prisma.storageLocation.findMany({
        where: { id: { in: rows.map((row) => row.storageLocationId) } },
      }),
    ]);

    const productMap = new Map(
      products.map((item) => [
        item.id,
        {
          name: item.name,
          categoryName: item.category?.name ?? null,
          origin: item.origin ?? null,
        },
      ]),
    );
    const locationMap = new Map(locations.map((item) => [item.id, item.name]));

    const data = rows
      .map((row) => {
        const qtyOnHand = Number(row.qtyOnHand ?? 0);
        const lowThresholdForRow = Math.max(0, Number(row.lowAlertThreshold ?? lowThreshold));
        const highThresholdForRow = Math.max(
          lowThresholdForRow + 1,
          Number(row.highAlertThreshold ?? highThreshold),
        );
        const hasCustomThreshold =
          row.lowAlertThreshold !== null || row.highAlertThreshold !== null;
        const isShortage = qtyOnHand <= lowThresholdForRow;
        const isExcess = qtyOnHand >= highThresholdForRow;

        if (!isShortage && !isExcess) {
          return null;
        }

        const productMeta = productMap.get(row.productId);

        return {
          id: `${row.productId}:${row.storageLocationId}`,
          productId: row.productId,
          productName: productMeta?.name ?? row.productId,
          productCategoryName: productMeta?.categoryName ?? null,
          productOrigin: productMeta?.origin ?? null,
          storageLocationId: row.storageLocationId,
          locationName: locationMap.get(row.storageLocationId) ?? row.storageLocationId,
          qtyOnHand,
          lowThreshold: lowThresholdForRow,
          highThreshold: highThresholdForRow,
          hasCustomThreshold,
          shortageQty: isShortage ? Math.max(0, lowThresholdForRow - qtyOnHand) : 0,
          excessQty: isExcess ? Math.max(0, qtyOnHand - highThresholdForRow) : 0,
          alertType: isShortage ? 'LOW_STOCK' : 'HIGH_STOCK',
          alertLabel: isShortage ? 'نقص' : 'فائض',
          suggestedAction: isShortage
            ? `المتاح ${qtyOnHand} والحد الأدنى ${lowThresholdForRow}. يفضّل إعادة الشراء.`
            : `المتاح ${qtyOnHand} والحد الأعلى ${highThresholdForRow}. يفضّل تصريف أو تحويل الكمية.`,
        };
      })
      .filter((row): row is NonNullable<typeof row> => Boolean(row))
      .filter((row) => {
        if (!query.search?.trim()) {
          return true;
        }

        const search = query.search.toLowerCase();
        return (
          row.productName.toLowerCase().includes(search) ||
          String(row.productCategoryName ?? '').toLowerCase().includes(search) ||
          String(row.productOrigin ?? '').toLowerCase().includes(search) ||
          row.locationName.toLowerCase().includes(search) ||
          row.alertLabel.toLowerCase().includes(search)
        );
      });

    return {
      data,
      totals: {
        lowThreshold,
        highThreshold,
        totalAlerts: data.length,
        lowCount: data.filter((row) => row.alertType === 'LOW_STOCK').length,
        highCount: data.filter((row) => row.alertType === 'HIGH_STOCK').length,
      },
    };
  }

  async materialFilters() {
    const [categories, savedOrigins, originsRows] = await Promise.all([
      this.prisma.productCategory.findMany({
        where: {
          deletedAt: null,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          code: true,
        },
        orderBy: [{ name: 'asc' }],
      }),
      this.prisma.productOrigin.findMany({
        where: {
          deletedAt: null,
          isActive: true,
        },
        select: {
          name: true,
        },
        orderBy: [{ name: 'asc' }],
      }),
      this.prisma.$queryRaw<Array<{ origin: string }>>`
        SELECT DISTINCT TRIM(origin) AS origin
        FROM products
        WHERE deleted_at IS NULL
          AND origin IS NOT NULL
          AND TRIM(origin) <> ''
        ORDER BY origin ASC
      `,
    ]);

    return {
      categories: categories.map((item) => ({
        id: item.id,
        name: item.name,
        code: item.code,
        label: [item.name, item.code].filter(Boolean).join(' - '),
      })),
      origins: Array.from(
        new Set([
          ...savedOrigins.map((item) => item.name?.trim()),
          ...originsRows.map((item) => item.origin?.trim()),
        ]),
      )
        .filter((value): value is string => Boolean(value)),
    };
  }

  async updateQuantityAlertThreshold(dto: UpdateQuantityAlertThresholdDto) {
    const current = await this.prisma.inventoryBalance.findFirst({
      where: {
        productId: dto.productId,
        storageLocationId: dto.storageLocationId,
      },
    });

    if (!current) {
      throw new NotFoundException('لم يتم العثور على رصيد هذه المادة ضمن هذا الموقع.');
    }

    const resolvedLow = Math.max(0, Number(dto.lowThreshold ?? current.lowAlertThreshold ?? 0));
    const resolvedHigh = Math.max(
      resolvedLow + 1,
      Number(dto.highThreshold ?? current.highAlertThreshold ?? resolvedLow + 1),
    );

    const updated = await this.prisma.inventoryBalance.update({
      where: { id: current.id },
      data: {
        lowAlertThreshold: resolvedLow,
        highAlertThreshold: resolvedHigh,
      },
    });

    return {
      productId: updated.productId,
      storageLocationId: updated.storageLocationId,
      lowThreshold: Number(updated.lowAlertThreshold ?? resolvedLow),
      highThreshold: Number(updated.highAlertThreshold ?? resolvedHigh),
    };
  }

  async stockLedger(query: ReportQueryDto) {
    const filteredProductIds = await this.resolveScopedProductIds(query);
    if (filteredProductIds && filteredProductIds.length === 0) {
      return {
        data: [],
        totals: {
          qtyIn: 0,
          qtyOut: 0,
          netQty: 0,
          lineValue: 0,
        },
      };
    }

    const range = this.resolveDateRange(query.dateFrom, query.dateTo);
    const compareRange = this.resolveDateRange(query.compareDateFrom, query.compareDateTo);

    const where = {
      ...(filteredProductIds ? { productId: { in: filteredProductIds } } : {}),
      ...(query.storageLocationId ? { storageLocationId: query.storageLocationId } : {}),
      entryStatus: 'POSTED' as const,
      ...this.dateRangeCondition('postingDate', range),
    };

    const [rows, totalsAggregate] = await Promise.all([
      this.prisma.stockLedgerEntry.findMany({
        where,
        orderBy: [{ postingDate: 'desc' }, { createdAt: 'desc' }],
        ...(query.search?.trim() ? {} : { take: query.pageSize ?? 100 }),
      }),
      this.prisma.stockLedgerEntry.aggregate({
        where,
        _sum: {
          qtyIn: true,
          qtyOut: true,
          signedQty: true,
          lineValue: true,
        },
      }),
    ]);

    const [products, locations, sourceDocumentLabels] = await Promise.all([
      this.prisma.product.findMany({
        where: { id: { in: rows.map((row) => row.productId) } },
        select: { id: true, name: true, code: true },
      }),
      this.prisma.storageLocation.findMany({
        where: { id: { in: rows.map((row) => row.storageLocationId) } },
        select: { id: true, name: true, code: true },
      }),
      this.resolveStockSourceDocumentLabels(rows),
    ]);
    const productMap = new Map(products.map((item) => [item.id, this.buildLookupLabel(item)]));
    const locationMap = new Map(locations.map((item) => [item.id, this.buildLookupLabel(item)]));
    const data = rows
      .map((row) => ({
        ...row,
        productName: productMap.get(row.productId) ?? row.productId,
        locationName: locationMap.get(row.storageLocationId) ?? row.storageLocationId,
        movementLabel: this.stockMovementLabel(row.movementType),
        sourceDocumentLabel:
          sourceDocumentLabels.get(`${row.sourceDocumentType}:${row.sourceDocumentId}`) ??
          this.fallbackSourceDocumentLabel(row.sourceDocumentType, row.sourceDocumentId),
      }))
      .filter((row) =>
        this.matchesSearch(query.search, [
          row.productName,
          row.locationName,
          row.movementLabel,
          row.sourceDocumentLabel,
        ]),
      );

    const totals = {
      qtyIn: query.search ? data.reduce((sum, row) => sum + Number(row.qtyIn ?? 0), 0) : Number(totalsAggregate._sum.qtyIn ?? 0),
      qtyOut: query.search ? data.reduce((sum, row) => sum + Number(row.qtyOut ?? 0), 0) : Number(totalsAggregate._sum.qtyOut ?? 0),
      netQty: query.search ? data.reduce((sum, row) => sum + Number(row.signedQty ?? 0), 0) : Number(totalsAggregate._sum.signedQty ?? 0),
      lineValue: query.search ? data.reduce((sum, row) => sum + Number(row.lineValue ?? 0), 0) : Number(totalsAggregate._sum.lineValue ?? 0),
    };

    const baseResponse = {
      data,
      totals,
      period: this.serializeRange(range),
    };

    if (!this.hasDateRange(compareRange)) {
      return baseResponse;
    }

    if (query.search?.trim()) {
      const compareRows = await this.prisma.stockLedgerEntry.findMany({
        where: {
          ...(filteredProductIds ? { productId: { in: filteredProductIds } } : {}),
          ...(query.storageLocationId ? { storageLocationId: query.storageLocationId } : {}),
          entryStatus: 'POSTED' as const,
          ...this.dateRangeCondition('postingDate', compareRange),
        },
        orderBy: [{ postingDate: 'desc' }, { createdAt: 'desc' }],
      });

      const [compareProducts, compareLocations, compareSourceDocumentLabels] = await Promise.all([
        this.prisma.product.findMany({
          where: { id: { in: compareRows.map((row) => row.productId) } },
          select: { id: true, name: true, code: true },
        }),
        this.prisma.storageLocation.findMany({
          where: { id: { in: compareRows.map((row) => row.storageLocationId) } },
          select: { id: true, name: true, code: true },
        }),
        this.resolveStockSourceDocumentLabels(compareRows),
      ]);

      const compareProductMap = new Map(
        compareProducts.map((item) => [item.id, this.buildLookupLabel(item)]),
      );
      const compareLocationMap = new Map(
        compareLocations.map((item) => [item.id, this.buildLookupLabel(item)]),
      );
      const compareData = compareRows
        .map((row) => ({
          ...row,
          productName: compareProductMap.get(row.productId) ?? row.productId,
          locationName: compareLocationMap.get(row.storageLocationId) ?? row.storageLocationId,
          movementLabel: this.stockMovementLabel(row.movementType),
          sourceDocumentLabel:
            compareSourceDocumentLabels.get(`${row.sourceDocumentType}:${row.sourceDocumentId}`) ??
            this.fallbackSourceDocumentLabel(row.sourceDocumentType, row.sourceDocumentId),
        }))
        .filter((row) =>
          this.matchesSearch(query.search, [
            row.productName,
            row.locationName,
            row.movementLabel,
            row.sourceDocumentLabel,
          ]),
        );

      const compareTotals = {
        qtyIn: compareData.reduce((sum, row) => sum + Number(row.qtyIn ?? 0), 0),
        qtyOut: compareData.reduce((sum, row) => sum + Number(row.qtyOut ?? 0), 0),
        netQty: compareData.reduce((sum, row) => sum + Number(row.signedQty ?? 0), 0),
        lineValue: compareData.reduce((sum, row) => sum + Number(row.lineValue ?? 0), 0),
      };

      return {
        ...baseResponse,
        comparisonPeriod: this.serializeRange(compareRange),
        comparison: this.buildComparisonBlock(totals, compareTotals),
      };
    }

    const compareAggregate = await this.prisma.stockLedgerEntry.aggregate({
      where: {
        ...(filteredProductIds ? { productId: { in: filteredProductIds } } : {}),
        ...(query.storageLocationId ? { storageLocationId: query.storageLocationId } : {}),
        entryStatus: 'POSTED' as const,
        ...this.dateRangeCondition('postingDate', compareRange),
      },
      _sum: {
        qtyIn: true,
        qtyOut: true,
        signedQty: true,
        lineValue: true,
      },
    });

    const compareTotals = {
      qtyIn: Number(compareAggregate._sum.qtyIn ?? 0),
      qtyOut: Number(compareAggregate._sum.qtyOut ?? 0),
      netQty: Number(compareAggregate._sum.signedQty ?? 0),
      lineValue: Number(compareAggregate._sum.lineValue ?? 0),
    };

    return {
      ...baseResponse,
      comparisonPeriod: this.serializeRange(compareRange),
      comparison: this.buildComparisonBlock(totals, compareTotals),
    };
  }

  async customerBalances(query: ReportQueryDto) {
    const rows = await this.prisma.customerBalance.findMany({
      where: query.customerId ? { customerId: query.customerId } : {},
      orderBy: { updatedAt: 'desc' },
    });
    const customers = await this.prisma.customer.findMany({
      where: { id: { in: rows.map((row) => row.customerId) } },
    });
    const customerMap = new Map(customers.map((item) => [item.id, item.name]));
    const data = rows
      .map((row) => ({
        ...row,
        customerName: customerMap.get(row.customerId) ?? row.customerId,
      }))
      .filter((row) =>
        query.search ? String(row.customerName).toLowerCase().includes(query.search.toLowerCase()) : true,
      );

    return {
      data,
      totals: {
        outstandingAmount: data.reduce((sum, row) => sum + Number(row.outstandingAmount ?? 0), 0),
      },
    };
  }

  async supplierBalances(query: ReportQueryDto) {
    const rows = await this.prisma.supplierBalance.findMany({
      where: query.supplierId ? { supplierId: query.supplierId } : {},
      orderBy: { updatedAt: 'desc' },
    });
    const suppliers = await this.prisma.supplier.findMany({
      where: { id: { in: rows.map((row) => row.supplierId) } },
    });
    const supplierMap = new Map(suppliers.map((item) => [item.id, item.name]));
    const data = rows
      .map((row) => ({
        ...row,
        supplierName: supplierMap.get(row.supplierId) ?? row.supplierId,
      }))
      .filter((row) =>
        query.search ? String(row.supplierName).toLowerCase().includes(query.search.toLowerCase()) : true,
      );

    return {
      data,
      totals: {
        outstandingAmount: data.reduce((sum, row) => sum + Number(row.outstandingAmount ?? 0), 0),
      },
    };
  }

  async cashBalances() {
    const rows = await this.prisma.cashBalance.findMany({ orderBy: { updatedAt: 'desc' } });
    const holders = await this.prisma.cashHolder.findMany({
      where: { id: { in: rows.map((row) => row.cashHolderId) } },
    });
    const holderMap = new Map(
      holders.map((item) => [
        item.id,
        {
          name: item.name,
          code: item.code,
          holderType: item.holderType,
          isActive: item.isActive,
        },
      ]),
    );
    const data = rows.map((row) => {
      const holder = holderMap.get(row.cashHolderId);

      return {
        ...row,
        cashHolderName: holder?.name ?? row.cashHolderId,
        cashHolderCode: holder?.code ?? '-',
        cashHolderType: holder?.holderType ?? '-',
        cashHolderStatus: holder?.isActive ? 'ACTIVE' : 'INACTIVE',
      };
    });

    return {
      data,
      totals: {
        currentAmount: data.reduce((sum, row) => sum + Number(row.currentAmount ?? 0), 0),
      },
    };
  }

  async vehicleCustodyBalances(query: ReportQueryDto) {
    const rows = await this.prisma.vehicleCustodyBalance.findMany({
      where: query.vehicleId ? { vehicleId: query.vehicleId } : {},
      orderBy: { updatedAt: 'desc' },
      ...(query.search?.trim() ? {} : { take: query.pageSize ?? 100 }),
    });
    const [vehicles, trips, products] = await Promise.all([
      this.prisma.vehicle.findMany({
        where: { id: { in: rows.map((row) => row.vehicleId) } },
        select: { id: true, name: true, code: true, plateNo: true },
      }),
      this.prisma.distributionTrip.findMany({
        where: { id: { in: rows.map((row) => row.distributionTripId) } },
        select: { id: true, documentNo: true },
      }),
      this.prisma.product.findMany({
        where: { id: { in: rows.map((row) => row.productId).filter((id): id is string => Boolean(id)) } },
        select: { id: true, name: true, code: true },
      }),
    ]);
    const vehicleMap = new Map(vehicles.map((item) => [item.id, this.buildLookupLabel(item)]));
    const tripMap = new Map(trips.map((item) => [item.id, item.documentNo]));
    const productMap = new Map(products.map((item) => [item.id, this.buildLookupLabel(item)]));
    const data = rows
      .map((row) => ({
        ...row,
        vehicleName: vehicleMap.get(row.vehicleId) ?? row.vehicleId,
        distributionTripNo: tripMap.get(row.distributionTripId) ?? row.distributionTripId,
        productName: row.productId ? (productMap.get(row.productId) ?? row.productId) : '-',
        custodyLabel: this.custodyDimensionLabel(row.custodyDimension),
      }))
      .filter((row) =>
        this.matchesSearch(query.search, [
          row.vehicleName,
          row.distributionTripNo,
          row.productName,
          row.custodyLabel,
        ]),
      );

    return {
      data,
    };
  }

  async tripSummary(query: ReportQueryDto) {
    const range = this.resolveDateRange(query.dateFrom, query.dateTo);
    const compareRange = this.resolveDateRange(query.compareDateFrom, query.compareDateTo);

    const where = {
      deletedAt: null,
      ...this.dateRangeCondition('tripDate', range),
    };

    const [rows, currentStats] = await Promise.all([
      this.prisma.distributionTrip.findMany({
        where,
        orderBy: { tripDate: 'desc' },
        ...(query.search?.trim() ? {} : { take: query.pageSize ?? 100 }),
      }),
      this.prisma.distributionTrip.groupBy({
        by: ['status'],
        where,
        _count: { _all: true },
      }),
    ]);

    const [vehicles, operators, locations, routeAreas] = await Promise.all([
      this.prisma.vehicle.findMany({
        where: { id: { in: rows.map((row) => row.vehicleId) } },
        select: { id: true, name: true, code: true, plateNo: true },
      }),
      this.prisma.operator.findMany({
        where: {
          id: {
            in: rows
              .flatMap((row) => [row.salesRepId, row.driverId])
              .filter((id): id is string => Boolean(id)),
          },
        },
        select: { id: true, name: true, code: true },
      }),
      this.prisma.storageLocation.findMany({
        where: { id: { in: rows.map((row) => row.sourceLocationId) } },
        select: { id: true, name: true, code: true },
      }),
      this.prisma.routeArea.findMany({
        where: { id: { in: rows.map((row) => row.routeAreaId).filter((id): id is string => Boolean(id)) } },
        select: { id: true, name: true, code: true },
      }),
    ]);
    const vehicleMap = new Map(vehicles.map((item) => [item.id, this.buildLookupLabel(item)]));
    const operatorMap = new Map(operators.map((item) => [item.id, this.buildLookupLabel(item)]));
    const locationMap = new Map(locations.map((item) => [item.id, this.buildLookupLabel(item)]));
    const routeAreaMap = new Map(routeAreas.map((item) => [item.id, this.buildLookupLabel(item)]));
    const data = rows
      .map((row) => ({
        ...row,
        vehicleName: vehicleMap.get(row.vehicleId) ?? row.vehicleId,
        salesRepName: operatorMap.get(row.salesRepId) ?? row.salesRepId,
        driverName: row.driverId ? (operatorMap.get(row.driverId) ?? row.driverId) : '-',
        sourceLocationName: locationMap.get(row.sourceLocationId) ?? row.sourceLocationId,
        routeAreaName: row.routeAreaId ? (routeAreaMap.get(row.routeAreaId) ?? row.routeAreaId) : '-',
      }))
      .filter((row) =>
        this.matchesSearch(query.search, [
          row.documentNo,
          row.vehicleName,
          row.salesRepName,
          row.driverName,
          row.sourceLocationName,
          row.routeAreaName,
        ]),
      );

    const totals = query.search
      ? this.countStatusRows(data)
      : this.toStatusCountMap(currentStats as Array<{ status: TripStatus; _count: unknown }>);
    const baseResponse = {
      period: this.serializeRange(range),
      data,
      totals,
    };

    if (!this.hasDateRange(compareRange)) {
      return baseResponse;
    }

    const compareStats = await this.prisma.distributionTrip.groupBy({
      by: ['status'],
      where: {
        deletedAt: null,
        ...this.dateRangeCondition('tripDate', compareRange),
      },
      _count: { _all: true },
    });
    const compareTotals = this.toStatusCountMap(compareStats as Array<{ status: TripStatus; _count: unknown }>);

    return {
      ...baseResponse,
      comparisonPeriod: this.serializeRange(compareRange),
      comparison: this.buildComparisonBlock(totals, compareTotals),
    };
  }

  async salesSummary(query: ReportQueryDto) {
    const range = this.resolveDateRange(query.dateFrom, query.dateTo);
    const compareRange = this.resolveDateRange(query.compareDateFrom, query.compareDateTo);

    const where = {
      ...this.dateRangeCondition('postingDate', range),
      deletedAt: null,
    };
    const approvedWhere = {
      ...this.dateRangeCondition('postingDate', range),
      status: DocumentStatus.APPROVED,
      deletedAt: null,
    };

    const [rows, totalsAggregate, invoicesCount] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where,
        orderBy: { postingDate: 'desc' },
        ...(query.search?.trim() ? {} : { take: query.pageSize ?? 100 }),
      }),
      this.prisma.salesInvoice.aggregate({
        where: approvedWhere,
        _sum: {
          totalAmount: true,
          cashAmount: true,
          creditAmount: true,
        },
      }),
      this.prisma.salesInvoice.count({ where: approvedWhere }),
    ]);

    const [customers, vehicles, locations, cashHolders, trips] = await Promise.all([
      this.prisma.customer.findMany({
        where: { id: { in: rows.map((row) => row.customerId) } },
        select: { id: true, name: true, code: true },
      }),
      this.prisma.vehicle.findMany({
        where: { id: { in: rows.map((row) => row.vehicleId).filter((id): id is string => Boolean(id)) } },
        select: { id: true, name: true, code: true, plateNo: true },
      }),
      this.prisma.storageLocation.findMany({
        where: { id: { in: rows.map((row) => row.storageLocationId).filter((id): id is string => Boolean(id)) } },
        select: { id: true, name: true, code: true },
      }),
      this.prisma.cashHolder.findMany({
        where: { id: { in: rows.map((row) => row.cashHolderId).filter((id): id is string => Boolean(id)) } },
        select: { id: true, name: true, code: true },
      }),
      this.prisma.distributionTrip.findMany({
        where: { id: { in: rows.map((row) => row.distributionTripId).filter((id): id is string => Boolean(id)) } },
        select: { id: true, documentNo: true },
      }),
    ]);
    const customerMap = new Map(customers.map((item) => [item.id, this.buildLookupLabel(item)]));
    const vehicleMap = new Map(vehicles.map((item) => [item.id, this.buildLookupLabel(item)]));
    const locationMap = new Map(locations.map((item) => [item.id, this.buildLookupLabel(item)]));
    const cashHolderMap = new Map(cashHolders.map((item) => [item.id, this.buildLookupLabel(item)]));
    const tripMap = new Map(trips.map((item) => [item.id, item.documentNo]));
    const data = rows
      .map((row) => ({
        ...row,
        customerName: customerMap.get(row.customerId) ?? row.customerId,
        vehicleName: row.vehicleId ? (vehicleMap.get(row.vehicleId) ?? row.vehicleId) : '-',
        storageLocationName: row.storageLocationId
          ? (locationMap.get(row.storageLocationId) ?? row.storageLocationId)
          : '-',
        cashHolderName: row.cashHolderId ? (cashHolderMap.get(row.cashHolderId) ?? row.cashHolderId) : '-',
        distributionTripNo: row.distributionTripId
          ? (tripMap.get(row.distributionTripId) ?? row.distributionTripId)
          : '-',
      }))
      .filter((row) =>
        this.matchesSearch(query.search, [
          row.documentNo,
          row.customerName,
          row.vehicleName,
          row.storageLocationName,
          row.cashHolderName,
          row.distributionTripNo,
        ]),
      );

    const totals = query.search?.trim()
      ? {
          totalAmount: data.reduce((sum, row) => sum + Number(row.totalAmount ?? 0), 0),
          cashAmount: data.reduce((sum, row) => sum + Number(row.cashAmount ?? 0), 0),
          creditAmount: data.reduce((sum, row) => sum + Number(row.creditAmount ?? 0), 0),
          invoicesCount: data.length,
        }
      : {
          totalAmount: Number(totalsAggregate._sum.totalAmount ?? 0),
          cashAmount: Number(totalsAggregate._sum.cashAmount ?? 0),
          creditAmount: Number(totalsAggregate._sum.creditAmount ?? 0),
          invoicesCount,
        };
    const baseResponse = {
      period: this.serializeRange(range),
      data,
      totals,
    };

    if (!this.hasDateRange(compareRange)) {
      return baseResponse;
    }

    const compareWhere = {
      ...this.dateRangeCondition('postingDate', compareRange),
      status: DocumentStatus.APPROVED,
      deletedAt: null,
    };
    const [compareAggregate, compareCount] = await Promise.all([
      this.prisma.salesInvoice.aggregate({
        where: compareWhere,
        _sum: {
          totalAmount: true,
          cashAmount: true,
          creditAmount: true,
        },
      }),
      this.prisma.salesInvoice.count({ where: compareWhere }),
    ]);

    const compareTotals = {
      totalAmount: Number(compareAggregate._sum.totalAmount ?? 0),
      cashAmount: Number(compareAggregate._sum.cashAmount ?? 0),
      creditAmount: Number(compareAggregate._sum.creditAmount ?? 0),
      invoicesCount: compareCount,
    };

    return {
      ...baseResponse,
      comparisonPeriod: this.serializeRange(compareRange),
      comparison: this.buildComparisonBlock(totals, compareTotals),
    };
  }

  async receiptsSummary(query: ReportQueryDto) {
    const range = this.resolveDateRange(query.dateFrom, query.dateTo);
    const compareRange = this.resolveDateRange(query.compareDateFrom, query.compareDateTo);

    const where = {
      ...this.dateRangeCondition('postingDate', range),
      deletedAt: null,
    };
    const approvedWhere = {
      ...this.dateRangeCondition('postingDate', range),
      status: DocumentStatus.APPROVED,
      deletedAt: null,
    };

    const [rows, totalsAggregate, receiptsCount] = await Promise.all([
      this.prisma.receiptVoucher.findMany({
        where,
        orderBy: { postingDate: 'desc' },
        ...(query.search?.trim() ? {} : { take: query.pageSize ?? 100 }),
      }),
      this.prisma.receiptVoucher.aggregate({
        where: approvedWhere,
        _sum: { totalAmount: true },
      }),
      this.prisma.receiptVoucher.count({ where: approvedWhere }),
    ]);

    const [customers, cashHolders, paymentMethods, trips] = await Promise.all([
      this.prisma.customer.findMany({
        where: { id: { in: rows.map((row) => row.customerId) } },
        select: { id: true, name: true, code: true },
      }),
      this.prisma.cashHolder.findMany({
        where: { id: { in: rows.map((row) => row.cashHolderId) } },
        select: { id: true, name: true, code: true },
      }),
      this.prisma.paymentMethod.findMany({
        where: { id: { in: rows.map((row) => row.paymentMethodId) } },
        select: { id: true, name: true, code: true },
      }),
      this.prisma.distributionTrip.findMany({
        where: { id: { in: rows.map((row) => row.distributionTripId).filter((id): id is string => Boolean(id)) } },
        select: { id: true, documentNo: true },
      }),
    ]);
    const customerMap = new Map(customers.map((item) => [item.id, this.buildLookupLabel(item)]));
    const cashHolderMap = new Map(cashHolders.map((item) => [item.id, this.buildLookupLabel(item)]));
    const paymentMethodMap = new Map(paymentMethods.map((item) => [item.id, this.buildLookupLabel(item)]));
    const tripMap = new Map(trips.map((item) => [item.id, item.documentNo]));
    const data = rows
      .map((row) => ({
        ...row,
        customerName: customerMap.get(row.customerId) ?? row.customerId,
        cashHolderName: cashHolderMap.get(row.cashHolderId) ?? row.cashHolderId,
        paymentMethodName: paymentMethodMap.get(row.paymentMethodId) ?? row.paymentMethodId,
        distributionTripNo: row.distributionTripId
          ? (tripMap.get(row.distributionTripId) ?? row.distributionTripId)
          : '-',
      }))
      .filter((row) =>
        this.matchesSearch(query.search, [
          row.documentNo,
          row.customerName,
          row.cashHolderName,
          row.paymentMethodName,
          row.distributionTripNo,
          row.referenceNo,
        ]),
      );

    const totals = query.search?.trim()
      ? {
          totalAmount: data.reduce((sum, row) => sum + Number(row.totalAmount ?? 0), 0),
          receiptsCount: data.length,
        }
      : {
          totalAmount: Number(totalsAggregate._sum.totalAmount ?? 0),
          receiptsCount,
        };
    const baseResponse = {
      period: this.serializeRange(range),
      data,
      totals,
    };

    if (!this.hasDateRange(compareRange)) {
      return baseResponse;
    }

    const compareWhere = {
      ...this.dateRangeCondition('postingDate', compareRange),
      status: DocumentStatus.APPROVED,
      deletedAt: null,
    };
    const [compareAggregate, compareCount] = await Promise.all([
      this.prisma.receiptVoucher.aggregate({
        where: compareWhere,
        _sum: { totalAmount: true },
      }),
      this.prisma.receiptVoucher.count({ where: compareWhere }),
    ]);

    const compareTotals = {
      totalAmount: Number(compareAggregate._sum.totalAmount ?? 0),
      receiptsCount: compareCount,
    };

    return {
      ...baseResponse,
      comparisonPeriod: this.serializeRange(compareRange),
      comparison: this.buildComparisonBlock(totals, compareTotals),
    };
  }

  async vehicleSettlementsSummary(query: ReportQueryDto) {
    const range = this.resolveDateRange(query.dateFrom, query.dateTo);
    const compareRange = this.resolveDateRange(query.compareDateFrom, query.compareDateTo);

    const where = {
      ...this.dateRangeCondition('postingDate', range),
      deletedAt: null,
    };
    const approvedWhere = {
      ...this.dateRangeCondition('postingDate', range),
      status: DocumentStatus.APPROVED,
      deletedAt: null,
    };

    const [rows, totalsAggregate, settlementsCount] = await Promise.all([
      this.prisma.vehicleSettlement.findMany({
        where,
        orderBy: { postingDate: 'desc' },
        ...(query.search?.trim() ? {} : { take: query.pageSize ?? 100 }),
      }),
      this.prisma.vehicleSettlement.aggregate({
        where: approvedWhere,
        _sum: {
          expectedCashAmount: true,
          actualCashAmount: true,
          cashDifferenceAmount: true,
        },
      }),
      this.prisma.vehicleSettlement.count({ where: approvedWhere }),
    ]);

    const [vehicles, trips, operators] = await Promise.all([
      this.prisma.vehicle.findMany({
        where: { id: { in: rows.map((row) => row.vehicleId) } },
        select: { id: true, name: true, code: true, plateNo: true },
      }),
      this.prisma.distributionTrip.findMany({
        where: { id: { in: rows.map((row) => row.distributionTripId) } },
        select: { id: true, documentNo: true },
      }),
      this.prisma.operator.findMany({
        where: { id: { in: rows.map((row) => row.salesRepId).filter((id): id is string => Boolean(id)) } },
        select: { id: true, name: true, code: true },
      }),
    ]);
    const vehicleMap = new Map(vehicles.map((item) => [item.id, this.buildLookupLabel(item)]));
    const tripMap = new Map(trips.map((item) => [item.id, item.documentNo]));
    const operatorMap = new Map(operators.map((item) => [item.id, this.buildLookupLabel(item)]));
    const data = rows
      .map((row) => ({
        ...row,
        vehicleName: vehicleMap.get(row.vehicleId) ?? row.vehicleId,
        distributionTripNo: tripMap.get(row.distributionTripId) ?? row.distributionTripId,
        salesRepName: row.salesRepId ? (operatorMap.get(row.salesRepId) ?? row.salesRepId) : '-',
      }))
      .filter((row) =>
        this.matchesSearch(query.search, [
          row.documentNo,
          row.vehicleName,
          row.distributionTripNo,
          row.salesRepName,
        ]),
      );

    const totals = query.search?.trim()
      ? {
          expectedCashAmount: data.reduce((sum, row) => sum + Number(row.expectedCashAmount ?? 0), 0),
          actualCashAmount: data.reduce((sum, row) => sum + Number(row.actualCashAmount ?? 0), 0),
          cashDifferenceAmount: data.reduce((sum, row) => sum + Number(row.cashDifferenceAmount ?? 0), 0),
          cashDifference: data.reduce((sum, row) => sum + Number(row.cashDifferenceAmount ?? 0), 0),
          settlementsCount: data.length,
        }
      : {
          expectedCashAmount: Number(totalsAggregate._sum.expectedCashAmount ?? 0),
          actualCashAmount: Number(totalsAggregate._sum.actualCashAmount ?? 0),
          cashDifferenceAmount: Number(totalsAggregate._sum.cashDifferenceAmount ?? 0),
          cashDifference: Number(totalsAggregate._sum.cashDifferenceAmount ?? 0),
          settlementsCount,
        };
    const baseResponse = {
      period: this.serializeRange(range),
      data,
      totals,
    };

    if (!this.hasDateRange(compareRange)) {
      return baseResponse;
    }

    const compareWhere = {
        ...this.dateRangeCondition('postingDate', compareRange),
        status: DocumentStatus.APPROVED,
        deletedAt: null,
    };
    const [compareAggregate, compareCount] = await Promise.all([
      this.prisma.vehicleSettlement.aggregate({
        where: compareWhere,
        _sum: {
          expectedCashAmount: true,
          actualCashAmount: true,
          cashDifferenceAmount: true,
        },
      }),
      this.prisma.vehicleSettlement.count({ where: compareWhere }),
    ]);

    const compareTotals = {
      expectedCashAmount: Number(compareAggregate._sum.expectedCashAmount ?? 0),
      actualCashAmount: Number(compareAggregate._sum.actualCashAmount ?? 0),
      cashDifferenceAmount: Number(compareAggregate._sum.cashDifferenceAmount ?? 0),
      cashDifference: Number(compareAggregate._sum.cashDifferenceAmount ?? 0),
      settlementsCount: compareCount,
    };

    return {
      ...baseResponse,
      comparisonPeriod: this.serializeRange(compareRange),
      comparison: this.buildComparisonBlock(totals, compareTotals),
    };
  }

  async profitSummary(profitPassword: string | undefined, query: ReportQueryDto) {
    await this.assertProfitReportPassword(profitPassword);

    const range = this.resolveDateRange(query.dateFrom, query.dateTo);
    const compareRange = this.resolveDateRange(query.compareDateFrom, query.compareDateTo);

    const current = await this.calculateProfitAndLoss(range);
    const baseResponse = {
      period: this.serializeRange(range),
      metrics: current.metrics,
      statement: current.statement,
      formulas: {
        netSales: 'صافي المبيعات = إجمالي المبيعات - مرتجعات المبيعات',
        grossProfit: 'مجمل الربح = صافي المبيعات - تكلفة البضاعة المباعة',
        operatingProfit: 'الربح التشغيلي = مجمل الربح - المصاريف التشغيلية',
        netProfit: 'صافي الربح = الربح التشغيلي + الإيرادات الأخرى - المصاريف الأخرى',
      },
      generatedAt: new Date().toISOString(),
    };

    if (!this.hasDateRange(compareRange)) {
      return baseResponse;
    }

    const compare = await this.calculateProfitAndLoss(compareRange);
    return {
      ...baseResponse,
      comparisonPeriod: this.serializeRange(compareRange),
      comparison: this.buildComparisonBlock(current.metrics, compare.metrics),
      comparisonStatement: compare.statement,
    };
  }
  async financialOverview(query: ReportQueryDto = {}) {
    const range = this.resolveDateRange(query.dateFrom, query.dateTo);
    const compareRange = this.resolveDateRange(query.compareDateFrom, query.compareDateTo);

    const [snapshot, salesTotals, receiptsTotals, expensesTotals] = await Promise.all([
      this.calculateCapitalSnapshot(),
      this.prisma.salesInvoice.aggregate({
        where: {
          ...this.dateRangeCondition('postingDate', range),
          status: DocumentStatus.APPROVED,
          deletedAt: null,
        },
        _sum: { totalAmount: true },
      }),
      this.prisma.receiptVoucher.aggregate({
        where: {
          ...this.dateRangeCondition('postingDate', range),
          status: DocumentStatus.APPROVED,
          deletedAt: null,
        },
        _sum: { totalAmount: true },
      }),
      this.prisma.expenseVoucher.aggregate({
        where: {
          ...this.dateRangeCondition('postingDate', range),
          status: DocumentStatus.APPROVED,
          deletedAt: null,
        },
        _sum: { totalAmount: true },
      }),
    ]);

    const totals = {
      inventoryValue: snapshot.inventoryValue,
      receivablesAmount: snapshot.receivablesAmount,
      payablesAmount: snapshot.payablesAmount,
      cashOnHand: snapshot.cashOnHand,
      salesAmount: Number(salesTotals._sum.totalAmount ?? 0),
      receiptsAmount: Number(receiptsTotals._sum.totalAmount ?? 0),
      expensesAmount: Number(expensesTotals._sum.totalAmount ?? 0),
    };
    const baseResponse = {
      period: this.serializeRange(range),
      totals,
    };

    if (!this.hasDateRange(compareRange)) {
      return baseResponse;
    }

    const [compareSalesTotals, compareReceiptsTotals, compareExpensesTotals] = await Promise.all([
      this.prisma.salesInvoice.aggregate({
        where: {
          ...this.dateRangeCondition('postingDate', compareRange),
          status: DocumentStatus.APPROVED,
          deletedAt: null,
        },
        _sum: { totalAmount: true },
      }),
      this.prisma.receiptVoucher.aggregate({
        where: {
          ...this.dateRangeCondition('postingDate', compareRange),
          status: DocumentStatus.APPROVED,
          deletedAt: null,
        },
        _sum: { totalAmount: true },
      }),
      this.prisma.expenseVoucher.aggregate({
        where: {
          ...this.dateRangeCondition('postingDate', compareRange),
          status: DocumentStatus.APPROVED,
          deletedAt: null,
        },
        _sum: { totalAmount: true },
      }),
    ]);

    const compareTotals = {
      inventoryValue: snapshot.inventoryValue,
      receivablesAmount: snapshot.receivablesAmount,
      payablesAmount: snapshot.payablesAmount,
      cashOnHand: snapshot.cashOnHand,
      salesAmount: Number(compareSalesTotals._sum.totalAmount ?? 0),
      receiptsAmount: Number(compareReceiptsTotals._sum.totalAmount ?? 0),
      expensesAmount: Number(compareExpensesTotals._sum.totalAmount ?? 0),
    };

    return {
      ...baseResponse,
      comparisonPeriod: this.serializeRange(compareRange),
      comparison: this.buildComparisonBlock(totals, compareTotals),
    };
  }

  async dashboardSummary(query: ReportQueryDto = {}) {
    const range = this.resolveDateRange(query.dateFrom, query.dateTo);
    const compareRange = this.resolveDateRange(query.compareDateFrom, query.compareDateTo);

    const [
      customers,
      suppliers,
      products,
      vehicles,
      openTrips,
      salesTotals,
      receiptsTotals,
      expensesTotals,
      financialOverview,
    ] = await Promise.all([
      this.prisma.customer.count(),
      this.prisma.supplier.count(),
      this.prisma.product.count(),
      this.prisma.vehicle.count(),
      this.prisma.distributionTrip.count({
        where: {
          status: TripStatus.OPEN,
          ...this.dateRangeCondition('tripDate', range),
        },
      }),
      this.prisma.salesInvoice.aggregate({
        where: {
          status: DocumentStatus.APPROVED,
          deletedAt: null,
          ...this.dateRangeCondition('postingDate', range),
        },
        _sum: { totalAmount: true },
      }),
      this.prisma.receiptVoucher.aggregate({
        where: {
          status: DocumentStatus.APPROVED,
          deletedAt: null,
          ...this.dateRangeCondition('postingDate', range),
        },
        _sum: { totalAmount: true },
      }),
      this.prisma.expenseVoucher.aggregate({
        where: {
          status: DocumentStatus.APPROVED,
          deletedAt: null,
          ...this.dateRangeCondition('postingDate', range),
        },
        _sum: { totalAmount: true },
      }),
      this.financialOverview(query),
    ]);

    const totals = {
      sales: Number(salesTotals._sum.totalAmount ?? 0),
      receipts: Number(receiptsTotals._sum.totalAmount ?? 0),
      expenses: Number(expensesTotals._sum.totalAmount ?? 0),
      cashOnHand: Number(financialOverview.totals.cashOnHand ?? 0),
      inventoryValue: Number(financialOverview.totals.inventoryValue ?? 0),
      receivables: Number(financialOverview.totals.receivablesAmount ?? 0),
      payables: Number(financialOverview.totals.payablesAmount ?? 0),
    };
    const baseResponse = {
      period: this.serializeRange(range),
      counts: {
        customers,
        suppliers,
        products,
        vehicles,
        openTrips,
      },
      totals,
    };

    if (!this.hasDateRange(compareRange)) {
      return baseResponse;
    }

    const [compareOpenTrips, compareSalesTotals, compareReceiptsTotals, compareExpensesTotals] = await Promise.all([
      this.prisma.distributionTrip.count({
        where: {
          status: TripStatus.OPEN,
          ...this.dateRangeCondition('tripDate', compareRange),
        },
      }),
      this.prisma.salesInvoice.aggregate({
        where: {
          status: DocumentStatus.APPROVED,
          deletedAt: null,
          ...this.dateRangeCondition('postingDate', compareRange),
        },
        _sum: { totalAmount: true },
      }),
      this.prisma.receiptVoucher.aggregate({
        where: {
          status: DocumentStatus.APPROVED,
          deletedAt: null,
          ...this.dateRangeCondition('postingDate', compareRange),
        },
        _sum: { totalAmount: true },
      }),
      this.prisma.expenseVoucher.aggregate({
        where: {
          status: DocumentStatus.APPROVED,
          deletedAt: null,
          ...this.dateRangeCondition('postingDate', compareRange),
        },
        _sum: { totalAmount: true },
      }),
    ]);

    const compareCounts = {
      customers,
      suppliers,
      products,
      vehicles,
      openTrips: compareOpenTrips,
    };
    const compareTotals = {
      sales: Number(compareSalesTotals._sum.totalAmount ?? 0),
      receipts: Number(compareReceiptsTotals._sum.totalAmount ?? 0),
      expenses: Number(compareExpensesTotals._sum.totalAmount ?? 0),
      cashOnHand: Number(financialOverview.totals.cashOnHand ?? 0),
      inventoryValue: Number(financialOverview.totals.inventoryValue ?? 0),
      receivables: Number(financialOverview.totals.receivablesAmount ?? 0),
      payables: Number(financialOverview.totals.payablesAmount ?? 0),
    };

    return {
      ...baseResponse,
      comparisonPeriod: this.serializeRange(compareRange),
      comparison: {
        counts: this.buildComparisonBlock(baseResponse.counts as Record<string, number>, compareCounts),
        totals: this.buildComparisonBlock(totals, compareTotals),
      },
    };
  }

  private resolveDateRange(fromInput?: string, toInput?: string): DateRange {
    const range: DateRange = {};

    if (fromInput?.trim()) {
      const fromDate = new Date(fromInput);
      if (Number.isNaN(fromDate.getTime())) {
        throw new BadRequestException(`Invalid dateFrom value: ${fromInput}`);
      }
      fromDate.setHours(0, 0, 0, 0);
      range.from = fromDate;
    }

    if (toInput?.trim()) {
      const toDate = new Date(toInput);
      if (Number.isNaN(toDate.getTime())) {
        throw new BadRequestException(`Invalid dateTo value: ${toInput}`);
      }
      toDate.setHours(23, 59, 59, 999);
      range.to = toDate;
    }

    if (range.from && range.to && range.from > range.to) {
      throw new BadRequestException('dateFrom cannot be after dateTo.');
    }

    return range;
  }

  private hasDateRange(range: DateRange) {
    return Boolean(range.from || range.to);
  }

  private serializeRange(range: DateRange) {
    return {
      from: range.from ? range.from.toISOString() : null,
      to: range.to ? range.to.toISOString() : null,
    };
  }

  private dateRangeCondition(field: string, range: DateRange) {
    if (!range.from && !range.to) {
      return {};
    }

    return {
      [field]: {
        ...(range.from ? { gte: range.from } : {}),
        ...(range.to ? { lte: range.to } : {}),
      },
    };
  }

  private buildComparisonBlock(currentValues: Record<string, number>, previousValues: Record<string, number>) {
    const keys = Array.from(new Set([...Object.keys(currentValues), ...Object.keys(previousValues)]));

    const metrics = keys.reduce<
      Record<
        string,
        {
          current: number;
          previous: number;
          difference: number;
          changePercent: number | null;
          direction: 'UP' | 'DOWN' | 'FLAT';
        }
      >
    >((accumulator, key) => {
      const current = Number(currentValues[key] ?? 0);
      const previous = Number(previousValues[key] ?? 0);
      const difference = current - previous;
      const changePercent = previous === 0 ? null : Number(((difference / Math.abs(previous)) * 100).toFixed(2));

      accumulator[key] = {
        current,
        previous,
        difference,
        changePercent,
        direction: difference > 0 ? 'UP' : difference < 0 ? 'DOWN' : 'FLAT',
      };
      return accumulator;
    }, {});

    return { metrics };
  }

  private toStatusCountMap(rows: Array<{ status: TripStatus; _count: unknown }>) {
    const map: Record<string, number> = {
      DRAFT: 0,
      OPEN: 0,
      IN_PROGRESS: 0,
      CLOSED: 0,
      CANCELLED: 0,
      total: 0,
    };

    for (const row of rows) {
      const count = this.extractGroupCount(row._count);
      map[row.status] = count;
      map.total += count;
    }

    return map;
  }

  private extractGroupCount(groupCount: unknown) {
    if (typeof groupCount === 'number') {
      return groupCount;
    }

    if (groupCount && typeof groupCount === 'object' && '_all' in groupCount) {
      return Number((groupCount as { _all?: number })._all ?? 0);
    }

    return 0;
  }

  private countStatusRows(rows: Array<{ status: string }>) {
    return rows.reduce<Record<string, number>>(
      (accumulator, row) => {
        accumulator[row.status] = Number(accumulator[row.status] ?? 0) + 1;
        accumulator.total += 1;
        return accumulator;
      },
      {
        DRAFT: 0,
        OPEN: 0,
        IN_PROGRESS: 0,
        CLOSED: 0,
        CANCELLED: 0,
        total: 0,
      },
    );
  }

  private matchesSearch(search: string | undefined, values: unknown[]) {
    const normalizedSearch = search?.trim().toLowerCase();
    if (!normalizedSearch) {
      return true;
    }

    return values.some((value) => String(value ?? '').toLowerCase().includes(normalizedSearch));
  }

  private buildLookupLabel(item: { name?: string | null; code?: string | null; plateNo?: string | null }) {
    return [item.name, item.code, item.plateNo]
      .map((part) => part?.trim())
      .filter((part): part is string => Boolean(part))
      .join(' - ');
  }

  private stockMovementLabel(value: StockMovementType | string) {
    const labels: Record<string, string> = {
      OPENING: 'رصيد افتتاحي',
      PURCHASE_RECEIPT: 'استلام شراء',
      TRANSFER_IN: 'تحويل وارد',
      TRANSFER_OUT: 'تحويل صادر',
      SALE_OUT: 'بيع',
      RETURN_IN: 'مرتجع وارد',
      ADJUSTMENT_IN: 'تسوية زيادة',
      ADJUSTMENT_OUT: 'تسوية نقص',
    };

    return labels[String(value)] ?? String(value);
  }

  private async resolveStockSourceDocumentLabels(
    rows: Array<{ sourceDocumentType: string; sourceDocumentId: string }>,
  ) {
    const idsByType = rows.reduce<Map<string, Set<string>>>((accumulator, row) => {
      const current = accumulator.get(row.sourceDocumentType) ?? new Set<string>();
      current.add(row.sourceDocumentId);
      accumulator.set(row.sourceDocumentType, current);
      return accumulator;
    }, new Map());

    const [
      openingBalances,
      purchaseInvoices,
      stockTransfers,
      salesInvoices,
      salesReturns,
      stockAdjustments,
      inventoryCounts,
    ] = await Promise.all([
      this.findDocumentNumbers('openingBalanceDocument', idsByType.get('OpeningBalanceDocument')),
      this.findDocumentNumbers('purchaseInvoice', idsByType.get('PurchaseInvoice')),
      this.findDocumentNumbers('stockTransferVoucher', idsByType.get('StockTransferVoucher')),
      this.findDocumentNumbers('salesInvoice', idsByType.get('SalesInvoice')),
      this.findDocumentNumbers('salesReturnVoucher', idsByType.get('SalesReturnVoucher')),
      this.findDocumentNumbers('stockAdjustmentVoucher', idsByType.get('StockAdjustmentVoucher')),
      this.findDocumentNumbers('inventoryCountDocument', idsByType.get('InventoryCountDocument')),
    ]);

    return new Map<string, string>([
      ...this.mapDocumentLabels('OpeningBalanceDocument', openingBalances),
      ...this.mapDocumentLabels('PurchaseInvoice', purchaseInvoices),
      ...this.mapDocumentLabels('StockTransferVoucher', stockTransfers),
      ...this.mapDocumentLabels('SalesInvoice', salesInvoices),
      ...this.mapDocumentLabels('SalesReturnVoucher', salesReturns),
      ...this.mapDocumentLabels('StockAdjustmentVoucher', stockAdjustments),
      ...this.mapDocumentLabels('InventoryCountDocument', inventoryCounts),
    ]);
  }

  private async findDocumentNumbers(
    model:
      | 'openingBalanceDocument'
      | 'purchaseInvoice'
      | 'stockTransferVoucher'
      | 'salesInvoice'
      | 'salesReturnVoucher'
      | 'stockAdjustmentVoucher'
      | 'inventoryCountDocument',
    ids?: Set<string>,
  ) {
    const values = Array.from(ids ?? []);
    if (values.length === 0) {
      return [];
    }

    switch (model) {
      case 'openingBalanceDocument':
        return this.prisma.openingBalanceDocument.findMany({
          where: { id: { in: values } },
          select: { id: true, documentNo: true },
        });
      case 'purchaseInvoice':
        return this.prisma.purchaseInvoice.findMany({
          where: { id: { in: values } },
          select: { id: true, documentNo: true },
        });
      case 'stockTransferVoucher':
        return this.prisma.stockTransferVoucher.findMany({
          where: { id: { in: values } },
          select: { id: true, documentNo: true },
        });
      case 'salesInvoice':
        return this.prisma.salesInvoice.findMany({
          where: { id: { in: values } },
          select: { id: true, documentNo: true },
        });
      case 'salesReturnVoucher':
        return this.prisma.salesReturnVoucher.findMany({
          where: { id: { in: values } },
          select: { id: true, documentNo: true },
        });
      case 'stockAdjustmentVoucher':
        return this.prisma.stockAdjustmentVoucher.findMany({
          where: { id: { in: values } },
          select: { id: true, documentNo: true },
        });
      case 'inventoryCountDocument':
        return this.prisma.inventoryCountDocument.findMany({
          where: { id: { in: values } },
          select: { id: true, documentNo: true },
        });
      default:
        return [];
    }
  }

  private mapDocumentLabels(
    documentType: string,
    documents: Array<{ id: string; documentNo: string }>,
  ) {
    return documents.map(
      (document) =>
        [
          `${documentType}:${document.id}`,
          `${this.sourceDocumentTypeLabel(documentType)} - ${document.documentNo}`,
        ] as const,
    );
  }

  private fallbackSourceDocumentLabel(sourceDocumentType: string, sourceDocumentId: string) {
    return `${this.sourceDocumentTypeLabel(sourceDocumentType)} - ${sourceDocumentId}`;
  }

  private sourceDocumentTypeLabel(value: string) {
    const labels: Record<string, string> = {
      OpeningBalanceDocument: 'رصيد افتتاحي',
      PurchaseInvoice: 'فاتورة شراء',
      StockTransferVoucher: 'تحويل مخزني',
      SalesInvoice: 'فاتورة مبيعات',
      SalesReturnVoucher: 'مرتجع مبيعات',
      StockAdjustmentVoucher: 'تسوية مخزون',
      InventoryCountDocument: 'مستند جرد',
      ProductsManagerBulkUpdate: 'إدارة المواد',
    };

    return labels[value] ?? value;
  }

  private custodyDimensionLabel(value: string) {
    const labels: Record<string, string> = {
      STOCK: 'بضاعة',
      CASH: 'نقدية',
    };

    return labels[value] ?? value;
  }

  private async calculateCapitalSnapshot() {
    const [inventoryBalances, receivablesTotals, payablesTotals, cashTotals] = await Promise.all([
      this.prisma.inventoryBalance.findMany({
        select: {
          productId: true,
          storageLocationId: true,
          qtyOnHand: true,
        },
      }),
      this.prisma.customerBalance.aggregate({
        _sum: { outstandingAmount: true },
      }),
      this.prisma.supplierBalance.aggregate({
        _sum: { outstandingAmount: true },
      }),
      this.prisma.cashBalance.aggregate({
        _sum: { currentAmount: true },
      }),
    ]);

    const inventoryValue = await this.calculateInventoryValue(inventoryBalances);

    return {
      inventoryValue,
      receivablesAmount: Number(receivablesTotals._sum.outstandingAmount ?? 0),
      payablesAmount: Number(payablesTotals._sum.outstandingAmount ?? 0),
      cashOnHand: Number(cashTotals._sum.currentAmount ?? 0),
    };
  }

  private async estimateStockCost(range: DateRange, sourceDocumentType: string, movementType: StockMovementType) {
    const rows = await this.prisma.stockLedgerEntry.findMany({
      where: {
        entryStatus: 'POSTED',
        sourceDocumentType,
        movementType,
        ...this.dateRangeCondition('postingDate', range),
      },
      select: {
        productId: true,
        storageLocationId: true,
        signedQty: true,
        postingDate: true,
        createdAt: true,
      },
      orderBy: [{ postingDate: 'asc' }, { createdAt: 'asc' }],
    });

    if (rows.length === 0) {
      return 0;
    }

    const latestUnitCostMap = await this.resolveEffectiveUnitCostByLedgerRow(rows);
    return rows.reduce((sum, row) => {
      const key = this.buildLedgerRowCostKey(row.productId, row.storageLocationId, row.postingDate, row.createdAt);
      const unitCost = latestUnitCostMap.get(key) ?? 0;
      return sum + Math.abs(Number(row.signedQty ?? 0)) * unitCost;
    }, 0);
  }

  private async calculateInventoryValue(
    rows: Array<{
      productId: string;
      storageLocationId: string;
      qtyOnHand: Prisma.Decimal | number | null;
    }>,
  ) {
    if (rows.length === 0) {
      return 0;
    }

    const [products, latestCostEntries] = await Promise.all([
      this.prisma.product.findMany({
        where: {
          id: { in: Array.from(new Set(rows.map((row) => row.productId))) },
        },
        select: {
          id: true,
          defaultPurchasePrice: true,
        },
      }),
      this.prisma.stockLedgerEntry.findMany({
        where: {
          productId: { in: Array.from(new Set(rows.map((row) => row.productId))) },
          storageLocationId: { in: Array.from(new Set(rows.map((row) => row.storageLocationId))) },
          entryStatus: 'POSTED',
          unitCost: { not: null },
        },
        select: {
          productId: true,
          storageLocationId: true,
          unitCost: true,
          postedAt: true,
          createdAt: true,
        },
        orderBy: [{ postedAt: 'desc' }, { createdAt: 'desc' }],
      }),
    ]);

    const defaultCostMap = new Map(products.map((item) => [item.id, Number(item.defaultPurchasePrice ?? 0)]));
    const latestCostMap = new Map<string, number>();

    for (const entry of latestCostEntries) {
      const key = `${entry.productId}:${entry.storageLocationId}`;
      if (!latestCostMap.has(key)) {
        latestCostMap.set(key, Number(entry.unitCost ?? 0));
      }
    }

    return rows.reduce((sum, row) => {
      const qtyOnHand = Number(row.qtyOnHand ?? 0);
      const unitCost =
        latestCostMap.get(`${row.productId}:${row.storageLocationId}`) ?? defaultCostMap.get(row.productId) ?? 0;
      return sum + qtyOnHand * unitCost;
    }, 0);
  }

  private async resolveEffectiveUnitCostByLedgerRow(
    rows: Array<{
      productId: string;
      storageLocationId: string;
      postingDate: Date;
      createdAt: Date;
    }>,
  ) {
    const productIds = Array.from(new Set(rows.map((row) => row.productId)));
    const storageLocationIds = Array.from(new Set(rows.map((row) => row.storageLocationId)));
    const latestPostingDate = rows.reduce<Date | null>(
      (latest, row) => (!latest || row.postingDate > latest ? row.postingDate : latest),
      null,
    );

    const [products, priorCostEntries] = await Promise.all([
      this.prisma.product.findMany({
        where: { id: { in: productIds } },
        select: {
          id: true,
          defaultPurchasePrice: true,
        },
      }),
      this.prisma.stockLedgerEntry.findMany({
        where: {
          productId: { in: productIds },
          storageLocationId: { in: storageLocationIds },
          entryStatus: 'POSTED',
          unitCost: { not: null },
          ...(latestPostingDate ? { postingDate: { lte: latestPostingDate } } : {}),
        },
        select: {
          productId: true,
          storageLocationId: true,
          unitCost: true,
          postingDate: true,
          createdAt: true,
        },
        orderBy: [{ postingDate: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);

    const defaultCostMap = new Map(products.map((item) => [item.id, Number(item.defaultPurchasePrice ?? 0)]));
    const entriesByPair = new Map<string, typeof priorCostEntries>();

    for (const entry of priorCostEntries) {
      const key = `${entry.productId}:${entry.storageLocationId}`;
      const bucket = entriesByPair.get(key);
      if (bucket) {
        bucket.push(entry);
      } else {
        entriesByPair.set(key, [entry]);
      }
    }

    const resolvedCostMap = new Map<string, number>();
    for (const row of rows) {
      const pairKey = `${row.productId}:${row.storageLocationId}`;
      const relevantEntries = entriesByPair.get(pairKey) ?? [];
      let unitCost = defaultCostMap.get(row.productId) ?? 0;

      for (const entry of relevantEntries) {
        const isEarlierPosting = entry.postingDate < row.postingDate;
        const isSamePostingEarlierCreate =
          entry.postingDate.getTime() === row.postingDate.getTime() && entry.createdAt <= row.createdAt;

        if (isEarlierPosting || isSamePostingEarlierCreate) {
          unitCost = Number(entry.unitCost ?? unitCost);
        } else {
          break;
        }
      }

      resolvedCostMap.set(
        this.buildLedgerRowCostKey(row.productId, row.storageLocationId, row.postingDate, row.createdAt),
        unitCost,
      );
    }

    return resolvedCostMap;
  }

  private buildLedgerRowCostKey(productId: string, storageLocationId: string, postingDate: Date, createdAt: Date) {
    return `${productId}:${storageLocationId}:${postingDate.toISOString()}:${createdAt.toISOString()}`;
  }

  private async calculateProfitAndLoss(range: DateRange) {
    const approvedSalesWhere = {
      ...this.dateRangeCondition('postingDate', range),
      status: DocumentStatus.APPROVED,
      deletedAt: null,
    };
    const approvedReturnsWhere = {
      ...this.dateRangeCondition('postingDate', range),
      status: DocumentStatus.APPROVED,
      deletedAt: null,
    };
    const approvedPurchasesWhere = {
      ...this.dateRangeCondition('postingDate', range),
      status: DocumentStatus.APPROVED,
      deletedAt: null,
    };
    const approvedExpensesWhere = {
      ...this.dateRangeCondition('postingDate', range),
      status: DocumentStatus.APPROVED,
      deletedAt: null,
    };
    const approvedSettlementsWhere = {
      ...this.dateRangeCondition('postingDate', range),
      status: DocumentStatus.APPROVED,
      deletedAt: null,
    };

    const [
      salesTotals,
      salesInvoicesCount,
      returnsTotals,
      purchaseTotals,
      purchaseInvoicesCount,
      expensesTotals,
      settlementsTotals,
      capitalSnapshot,
      salesCost,
      returnsCost,
    ] = await Promise.all([
      this.prisma.salesInvoice.aggregate({
        where: approvedSalesWhere,
        _sum: { totalAmount: true },
      }),
      this.prisma.salesInvoice.count({ where: approvedSalesWhere }),
      this.prisma.salesReturnVoucher.aggregate({
        where: approvedReturnsWhere,
        _sum: { totalAmount: true },
      }),
      this.prisma.purchaseInvoice.aggregate({
        where: approvedPurchasesWhere,
        _sum: { totalAmount: true },
      }),
      this.prisma.purchaseInvoice.count({ where: approvedPurchasesWhere }),
      this.prisma.expenseVoucher.aggregate({
        where: approvedExpensesWhere,
        _sum: { totalAmount: true },
      }),
      this.prisma.vehicleSettlement.aggregate({
        where: approvedSettlementsWhere,
        _sum: { cashDifferenceAmount: true },
      }),
      this.calculateCapitalSnapshot(),
      this.estimateStockCost(range, 'SalesInvoice', 'SALE_OUT'),
      this.estimateStockCost(range, 'SalesReturnVoucher', 'RETURN_IN'),
    ]);

    const grossSalesAmount = Number(salesTotals._sum.totalAmount ?? 0);
    const salesReturnsAmount = Number(returnsTotals._sum.totalAmount ?? 0);
    const netSalesAmount = grossSalesAmount - salesReturnsAmount;
    const purchaseAmount = Number(purchaseTotals._sum.totalAmount ?? 0);
    const costOfGoodsSoldAmount = salesCost - returnsCost;
    const grossProfitAmount = netSalesAmount - costOfGoodsSoldAmount;
    const operatingExpensesAmount = Number(expensesTotals._sum.totalAmount ?? 0);
    const operatingProfitAmount = grossProfitAmount - operatingExpensesAmount;
    const settlementDifference = Number(settlementsTotals._sum.cashDifferenceAmount ?? 0);
    const otherIncomeAmount = settlementDifference > 0 ? settlementDifference : 0;
    const otherExpensesAmount = settlementDifference < 0 ? Math.abs(settlementDifference) : 0;
    const netProfitAmount = operatingProfitAmount + otherIncomeAmount - otherExpensesAmount;
    const openingCapitalAmount =
      capitalSnapshot.cashOnHand +
      capitalSnapshot.inventoryValue +
      capitalSnapshot.receivablesAmount -
      capitalSnapshot.payablesAmount;
    const estimatedCapitalAmount = openingCapitalAmount + netProfitAmount;
    const profitMarginPercent =
      netSalesAmount === 0 ? 0 : Number(((netProfitAmount / Math.abs(netSalesAmount)) * 100).toFixed(2));

    return {
      metrics: {
        openingCapitalAmount,
        salesAmount: grossSalesAmount,
        salesReturnsAmount,
        netSalesAmount,
        purchaseAmount,
        costOfGoodsSoldAmount,
        grossProfitAmount,
        operatingExpensesAmount,
        operatingProfitAmount,
        otherIncomeAmount,
        otherExpensesAmount,
        netProfitAmount,
        estimatedCapitalAmount,
        salesInvoicesCount,
        purchaseInvoicesCount,
        profitMarginPercent,
      },
      statement: {
        revenue: {
          grossSalesAmount,
          salesReturnsAmount,
          netSalesAmount,
        },
        costOfGoodsSold: {
          amount: costOfGoodsSoldAmount,
        },
        grossProfitAmount,
        operatingExpenses: {
          amount: operatingExpensesAmount,
        },
        operatingProfitAmount,
        nonOperating: {
          otherIncomeAmount,
          otherExpensesAmount,
        },
        netProfitAmount,
      },
    };
  }

  private async resolveScopedProductIds(query: ReportQueryDto) {
    const narrowedProductIds = await this.resolveNarrowedProductIds(query);

    if (query.productId && narrowedProductIds) {
      return narrowedProductIds.includes(query.productId) ? [query.productId] : [];
    }

    if (query.productId) {
      return [query.productId];
    }

    return narrowedProductIds;
  }

  private async resolveNarrowedProductIds(query: ReportQueryDto) {
    const origin = query.productOrigin?.trim();

    if (!query.productCategoryId && !origin) {
      return null;
    }

    const products = await this.prisma.product.findMany({
      where: {
        deletedAt: null,
        ...(query.productCategoryId ? { productCategoryId: query.productCategoryId } : {}),
        ...(origin
          ? {
              origin: {
                equals: origin,
              },
            }
          : {}),
      },
      select: { id: true },
    });

    return products.map((item) => item.id);
  }

  private async assertProfitReportPassword(inputPassword: string | undefined) {
    const configuredPassword = await this.getProfitReportPasswordConfig();

    if (!configuredPassword.passwordHash && !configuredPassword.legacyPassword) {
      throw new BadRequestException('لم يتم تعيين كلمة سر تقرير الأرباح بعد. حدّدها من الإعدادات الرئيسية أولًا.');
    }

    if (!inputPassword) {
      throw new BadRequestException('كلمة سر تقرير الأرباح غير صحيحة.');
    }

    if (configuredPassword.passwordHash) {
      const matches = await this.passwordService.compare(inputPassword, configuredPassword.passwordHash);
      if (!matches) {
        throw new BadRequestException('كلمة سر تقرير الأرباح غير صحيحة.');
      }

      return;
    }

    if (!safePasswordCompare(inputPassword, configuredPassword.legacyPassword)) {
      throw new BadRequestException('كلمة سر تقرير الأرباح غير صحيحة.');
    }
  }

  private async getProfitReportPasswordConfig() {
    const settings = await this.prisma.appSetting.findUnique({
      where: { singletonKey: 'default' },
      select: { profitReportPasswordHash: true },
    });

    return {
      passwordHash: settings?.profitReportPasswordHash?.trim() ?? '',
      legacyPassword: process.env.PROFIT_REPORT_PASSWORD?.trim() || process.env.PROFITS_REPORT_PASSWORD?.trim() || '',
    };
  }
}

function safePasswordCompare(input: string, expected: string) {
  const inputHash = createHash('sha256').update(input).digest();
  const expectedHash = createHash('sha256').update(expected).digest();
  return timingSafeEqual(inputHash, expectedHash);
}

