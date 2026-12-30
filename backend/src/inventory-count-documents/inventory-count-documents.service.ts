import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AdjustmentDirection, DocumentStatus, Prisma, ReasonType } from '@prisma/client';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import { toDate } from '../common/utils/date.util';
import { PostingService } from '../posting/posting.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateInventoryCountDocumentDto,
  InventoryCountLineInputDto,
  QueryInventoryCountDocumentsDto,
  QueryInventoryCountSnapshotDto,
  UpdateInventoryCountDocumentDto,
} from './inventory-count-documents.dto';

const ZERO_EPSILON = 1e-9;

type PreparedLine = {
  productId: string;
  unitId: string;
  systemQty: string;
  countedQty: string;
  differenceQty: string;
  unitCost: string | null;
  lineValue: string | null;
  notes?: string;
};

@Injectable()
export class InventoryCountDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly postingService: PostingService,
  ) {}

  async create(dto: CreateInventoryCountDocumentDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.ensureStorageLocationExists(tx, dto.storageLocationId);
      const preparedLines = await this.prepareLinesForPersist(tx, dto.storageLocationId, dto.lines);

      const header = await tx.inventoryCountDocument.create({
        data: {
          documentNo: dto.documentNo,
          documentDate: toDate(dto.documentDate),
          postingDate: toDate(dto.postingDate),
          status: DocumentStatus.DRAFT,
          storageLocationId: dto.storageLocationId,
          notes: dto.notes,
          createdBy: dto.createdBy,
        },
      });

      await tx.inventoryCountLine.createMany({
        data: preparedLines.map((line, index) => ({
          inventoryCountDocumentId: header.id,
          lineNo: index + 1,
          productId: line.productId,
          unitId: line.unitId,
          systemQty: line.systemQty,
          countedQty: line.countedQty,
          differenceQty: line.differenceQty,
          unitCost: line.unitCost,
          lineValue: line.lineValue,
          notes: line.notes,
          createdBy: dto.createdBy,
        })),
      });

      return this.findOneWithLines(tx, header.id);
    });
  }

  async findAll(query: QueryInventoryCountDocumentsDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const search = (query.search ?? '').trim().toLowerCase();
    const where: Prisma.InventoryCountDocumentWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.storageLocationId ? { storageLocationId: query.storageLocationId } : {}),
    };
    const shouldFilterAfterEnrichment = search.length > 0;

    const [data, totalBeforeSearch] = await this.prisma.$transaction([
      this.prisma.inventoryCountDocument.findMany({
        where,
        ...(shouldFilterAfterEnrichment ? {} : { skip, take }),
        orderBy: [{ documentDate: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.inventoryCountDocument.count({ where }),
    ]);

    const storageLocationIds = Array.from(
      new Set(data.map((item) => item.storageLocationId).filter((id): id is string => Boolean(id))),
    );
    const adjustmentIds = Array.from(
      new Set(data.map((item) => item.generatedAdjustmentVoucherId).filter((id): id is string => Boolean(id))),
    );

    const [locations, adjustments] = await Promise.all([
      storageLocationIds.length
        ? this.prisma.storageLocation.findMany({
            where: { id: { in: storageLocationIds } },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve([]),
      adjustmentIds.length
        ? this.prisma.stockAdjustmentVoucher.findMany({
            where: { id: { in: adjustmentIds } },
            select: { id: true, documentNo: true, status: true },
          })
        : Promise.resolve([]),
    ]);

    const locationMap = new Map(
      locations.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );
    const adjustmentMap = new Map(adjustments.map((item) => [item.id, item]));

    const enriched = data.map((item) => ({
      ...item,
      storageLocationName: locationMap.get(item.storageLocationId) ?? null,
      generatedAdjustmentDocumentNo: item.generatedAdjustmentVoucherId
        ? adjustmentMap.get(item.generatedAdjustmentVoucherId)?.documentNo ?? null
        : null,
      generatedAdjustmentStatus: item.generatedAdjustmentVoucherId
        ? adjustmentMap.get(item.generatedAdjustmentVoucherId)?.status ?? null
        : null,
    }));

    const filtered = shouldFilterAfterEnrichment
      ? enriched.filter((item) =>
          [
            item.documentNo,
            item.notes,
            item.storageLocationName,
            item.generatedAdjustmentDocumentNo,
            item.status,
          ]
            .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
            .some((value) => value.toLowerCase().includes(search)),
        )
      : enriched;

    const pagedData = shouldFilterAfterEnrichment ? filtered.slice(skip, skip + take) : filtered;
    const total = shouldFilterAfterEnrichment ? filtered.length : totalBeforeSearch;

    return toPaginatedResult(pagedData, total, page, pageSize);
  }

  async snapshot(query: QueryInventoryCountSnapshotDto) {
    const productIds = Array.from(
      new Set(
        query.productIds
          .split(',')
          .map((value) => value.trim())
          .filter((value) => value.length > 0),
      ),
    );

    if (productIds.length === 0) {
      return { data: [] };
    }

    await this.ensureStorageLocationExists(this.prisma, query.storageLocationId);

    const [balances, products, latestCostMap] = await Promise.all([
      this.prisma.inventoryBalance.findMany({
        where: {
          storageLocationId: query.storageLocationId,
          productId: { in: productIds },
        },
        select: {
          productId: true,
          qtyOnHand: true,
        },
      }),
      this.prisma.product.findMany({
        where: { id: { in: productIds } },
        select: {
          id: true,
          defaultPurchasePrice: true,
        },
      }),
      this.resolveLatestUnitCostMap(this.prisma, query.storageLocationId, productIds),
    ]);

    const systemQtyMap = new Map(balances.map((item) => [item.productId, Number(item.qtyOnHand ?? 0)]));
    const unitCostMap = new Map(products.map((item) => [item.id, Number(item.defaultPurchasePrice ?? 0)]));

    return {
      data: productIds.map((productId) => ({
        productId,
        systemQty: systemQtyMap.get(productId) ?? 0,
        unitCost: latestCostMap.get(productId) ?? unitCostMap.get(productId) ?? 0,
      })),
    };
  }

  async findOne(id: string) {
    return this.findOneWithLines(this.prisma, id);
  }

  async update(id: string, dto: UpdateInventoryCountDocumentDto) {
    const current = await this.findOne(id);
    if (current.header.status === DocumentStatus.APPROVED || current.header.status === DocumentStatus.CANCELLED) {
      throw new BadRequestException('اا يمكن تعديا مستند جرد معتمد أو ماغي.');
    }

    return this.prisma.$transaction(async (tx) => {
      const targetStorageLocationId = dto.storageLocationId ?? current.header.storageLocationId;
      await this.ensureStorageLocationExists(tx, targetStorageLocationId);

      await tx.inventoryCountDocument.update({
        where: { id },
        data: {
          documentNo: dto.documentNo,
          documentDate: dto.documentDate ? toDate(dto.documentDate) : undefined,
          postingDate: dto.postingDate ? toDate(dto.postingDate) : undefined,
          storageLocationId: dto.storageLocationId,
          notes: dto.notes,
          updatedBy: dto.updatedBy,
        },
      });

      if (dto.lines) {
        const preparedLines = await this.prepareLinesForPersist(tx, targetStorageLocationId, dto.lines);

        await tx.inventoryCountLine.deleteMany({ where: { inventoryCountDocumentId: id } });
        await tx.inventoryCountLine.createMany({
          data: preparedLines.map((line, index) => ({
            inventoryCountDocumentId: id,
            lineNo: index + 1,
            productId: line.productId,
            unitId: line.unitId,
            systemQty: line.systemQty,
            countedQty: line.countedQty,
            differenceQty: line.differenceQty,
            unitCost: line.unitCost,
            lineValue: line.lineValue,
            notes: line.notes,
            createdBy: dto.updatedBy,
          })),
        });
      }

      return this.findOneWithLines(tx, id);
    });
  }

  async approve(id: string, approvedBy?: string) {
    const document = await this.findOne(id);
    if (document.header.status === DocumentStatus.APPROVED) {
      throw new BadRequestException('مستند ااجرد معتمد مسبقًا.');
    }
    if (document.header.status === DocumentStatus.CANCELLED) {
      throw new BadRequestException('اا يمكن اعتماد مستند جرد ماغي.');
    }

    return this.prisma.$transaction(async (tx) => {
      if (document.lines.length === 0) {
        throw new BadRequestException('مستند ااجرد اا يحتوي عاى بنود.');
      }

      const adjustmentPayload = this.buildAdjustmentPayload(document.lines);
      let generatedAdjustmentVoucherId: string | null = null;

      if (adjustmentPayload.length > 0) {
        const reasonCodeId = await this.resolveAdjustmentReasonCode(tx, approvedBy ?? document.header.createdBy ?? undefined);
        const adjustmentDocumentNo = await this.generateAdjustmentDocumentNo(tx, document.header.documentNo);

        const adjustmentHeader = await tx.stockAdjustmentVoucher.create({
          data: {
            documentNo: adjustmentDocumentNo,
            documentDate: document.header.documentDate,
            postingDate: document.header.postingDate,
            status: DocumentStatus.APPROVED,
            storageLocationId: document.header.storageLocationId,
            reasonCodeId,
            notes: `Auto-generated from inventory count ${document.header.documentNo}`,
            createdBy: approvedBy ?? document.header.createdBy ?? undefined,
            approvedAt: new Date(),
            approvedBy,
          },
        });

        await tx.stockAdjustmentLine.createMany({
          data: adjustmentPayload.map((line, index) => ({
            stockAdjustmentVoucherId: adjustmentHeader.id,
            lineNo: index + 1,
            productId: line.productId,
            unitId: line.unitId,
            adjustmentDirection: line.adjustmentDirection,
            qty: line.qty,
            unitCost: line.unitCost,
            lineValue: line.lineValue,
            notes: line.notes,
            createdBy: approvedBy ?? document.header.createdBy ?? undefined,
          })),
        });

        const adjustmentLines = await tx.stockAdjustmentLine.findMany({
          where: { stockAdjustmentVoucherId: adjustmentHeader.id },
          orderBy: { lineNo: 'asc' },
        });

        await this.postingService.postStockAdjustment(tx as never, adjustmentHeader, adjustmentLines);
        generatedAdjustmentVoucherId = adjustmentHeader.id;
      }

      await tx.inventoryCountDocument.update({
        where: { id },
        data: {
          status: DocumentStatus.APPROVED,
          approvedAt: new Date(),
          approvedBy,
          generatedAdjustmentVoucherId,
        },
      });

      return this.findOneWithLines(tx, id);
    });
  }

  async cancel(id: string, cancelledBy?: string) {
    const document = await this.findOne(id);
    if (document.header.status === DocumentStatus.CANCELLED) {
      throw new BadRequestException('مستند ااجرد ماغي مسبقًا.');
    }

    return this.prisma.$transaction(async (tx) => {
      if (document.header.status === DocumentStatus.APPROVED && document.header.generatedAdjustmentVoucherId) {
        const adjustmentHeader = await tx.stockAdjustmentVoucher.findUnique({
          where: { id: document.header.generatedAdjustmentVoucherId },
        });

        if (adjustmentHeader && adjustmentHeader.status === DocumentStatus.APPROVED) {
          const adjustmentLines = await tx.stockAdjustmentLine.findMany({
            where: { stockAdjustmentVoucherId: adjustmentHeader.id },
            orderBy: { lineNo: 'asc' },
          });
          await this.postingService.postStockAdjustment(tx as never, adjustmentHeader, adjustmentLines, true);
          await this.postingService.markEntriesReversed(tx as never, 'StockAdjustmentVoucher', adjustmentHeader.id);
        }

        if (adjustmentHeader) {
          await tx.stockAdjustmentVoucher.update({
            where: { id: adjustmentHeader.id },
            data: {
              status: DocumentStatus.CANCELLED,
              cancelledAt: new Date(),
              cancelledBy,
            },
          });
        }
      }

      await tx.inventoryCountDocument.update({
        where: { id },
        data: {
          status: DocumentStatus.CANCELLED,
          cancelledAt: new Date(),
          cancelledBy,
        },
      });

      return this.findOneWithLines(tx, id);
    });
  }

  private async findOneWithLines(client: PrismaService | Prisma.TransactionClient, id: string) {
    const header = await client.inventoryCountDocument.findUnique({ where: { id } });
    if (!header || header.deletedAt) {
      throw new NotFoundException('مستند ااجرد غير موجود.');
    }

    const lines = await client.inventoryCountLine.findMany({
      where: { inventoryCountDocumentId: id },
      orderBy: { lineNo: 'asc' },
    });

    const [location, generatedAdjustment] = await Promise.all([
      client.storageLocation.findUnique({
        where: { id: header.storageLocationId },
        select: { id: true, name: true, code: true },
      }),
      header.generatedAdjustmentVoucherId
        ? client.stockAdjustmentVoucher.findUnique({
            where: { id: header.generatedAdjustmentVoucherId },
            select: { id: true, documentNo: true, status: true },
          })
        : Promise.resolve(null),
    ]);

    const headerWithLabels = {
      ...header,
      storageLocationName: location ? [location.name, location.code].filter(Boolean).join(' - ') : null,
      generatedAdjustmentDocumentNo: generatedAdjustment?.documentNo ?? null,
      generatedAdjustmentStatus: generatedAdjustment?.status ?? null,
      totalDifferenceQty: this.formatSignedDecimal(
        lines.reduce((sum, line) => sum + Number(line.differenceQty), 0),
        6,
      ),
    };

    return { header: headerWithLabels, lines };
  }

  private async prepareLinesForPersist(
    tx: Prisma.TransactionClient,
    storageLocationId: string,
    inputLines: InventoryCountLineInputDto[],
  ): Promise<PreparedLine[]> {
    if (inputLines.length === 0) {
      throw new BadRequestException('يجب إضافة بند جرد واحد عاى ااأقا.');
    }

    const productIdSet = new Set<string>();
    for (const line of inputLines) {
      if (productIdSet.has(line.productId)) {
        throw new BadRequestException('لا يمكن تكرار نفس المادة أكثر من مرة داخل مستند الجرد.');
      }
      productIdSet.add(line.productId);
    }

    const productIds = Array.from(productIdSet);
    const [balances, products, latestCostMap] = await Promise.all([
      tx.inventoryBalance.findMany({
        where: {
          storageLocationId,
          productId: { in: productIds },
        },
        select: {
          productId: true,
          qtyOnHand: true,
        },
      }),
      tx.product.findMany({
        where: { id: { in: productIds } },
        select: {
          id: true,
          defaultPurchasePrice: true,
        },
      }),
      this.resolveLatestUnitCostMap(tx, storageLocationId, productIds),
    ]);

    const systemQtyMap = new Map(balances.map((item) => [item.productId, Number(item.qtyOnHand ?? 0)]));
    const defaultUnitCostMap = new Map(
      products.map((item) => [item.id, item.defaultPurchasePrice ? Number(item.defaultPurchasePrice) : null]),
    );

    return inputLines.map((line) => {
      const countedQty = this.parseNonNegativeNumber(line.countedQty, 'ااعدد اافعاي');
      const systemQty =
        line.systemQty !== undefined
          ? this.parseFiniteNumber(line.systemQty, 'ااعدد اادفتري')
          : (systemQtyMap.get(line.productId) ?? 0);
      const differenceQty = this.normalizeNearZero(countedQty - systemQty);
      const providedUnitCost = line.unitCost !== undefined ? this.parseNonNegativeNumber(line.unitCost, 'تكافة ااوحدة') : null;
      const unitCost =
        providedUnitCost ?? latestCostMap.get(line.productId) ?? defaultUnitCostMap.get(line.productId) ?? null;
      const lineValue = unitCost === null ? null : this.normalizeNearZero(differenceQty * unitCost);

      return {
        productId: line.productId,
        unitId: line.unitId,
        systemQty: this.formatSignedDecimal(systemQty, 6),
        countedQty: this.formatSignedDecimal(countedQty, 6),
        differenceQty: this.formatSignedDecimal(differenceQty, 6),
        unitCost: unitCost === null ? null : this.formatSignedDecimal(unitCost, 6),
        lineValue: lineValue === null ? null : this.formatSignedDecimal(lineValue, 2),
        notes: line.notes?.trim() || undefined,
      };
    });
  }

  private buildAdjustmentPayload(lines: Array<{ productId: string; unitId: string; differenceQty: Prisma.Decimal | number | string; unitCost: Prisma.Decimal | number | string | null; notes: string | null }>) {
    return lines
      .map((line) => {
        const differenceQty = this.normalizeNearZero(Number(line.differenceQty ?? 0));
        if (Math.abs(differenceQty) < ZERO_EPSILON) {
          return null;
        }

        const qty = Math.abs(differenceQty);
        const unitCost = line.unitCost === null ? null : this.normalizeNearZero(Number(line.unitCost));
        const lineValue = unitCost === null ? null : this.normalizeNearZero(qty * unitCost);

        return {
          productId: line.productId,
          unitId: line.unitId,
          adjustmentDirection:
            differenceQty > 0 ? AdjustmentDirection.INCREASE : AdjustmentDirection.DECREASE,
          qty: this.formatSignedDecimal(qty, 6),
          unitCost: unitCost === null ? null : this.formatSignedDecimal(unitCost, 6),
          lineValue: lineValue === null ? null : this.formatSignedDecimal(lineValue, 2),
          notes: line.notes,
        };
      })
      .filter((line): line is NonNullable<typeof line> => Boolean(line));
  }

  private async resolveLatestUnitCostMap(
    tx: PrismaService | Prisma.TransactionClient,
    storageLocationId: string,
    productIds: string[],
  ) {
    if (productIds.length === 0) {
      return new Map<string, number>();
    }

    const entries = await tx.stockLedgerEntry.findMany({
      where: {
        storageLocationId,
        productId: { in: productIds },
        entryStatus: 'POSTED',
        unitCost: { not: null },
      },
      select: {
        productId: true,
        unitCost: true,
      },
      orderBy: [{ postedAt: 'desc' }, { createdAt: 'desc' }],
    });

    const latestCostMap = new Map<string, number>();
    for (const entry of entries) {
      if (!latestCostMap.has(entry.productId)) {
        latestCostMap.set(entry.productId, Number(entry.unitCost ?? 0));
      }
    }

    return latestCostMap;
  }

  private async resolveAdjustmentReasonCode(tx: Prisma.TransactionClient, actorId?: string) {
    const existingReason = await tx.reasonCode.findFirst({
      where: {
        reasonType: ReasonType.ADJUSTMENT,
        isActive: true,
        deletedAt: null,
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });

    if (existingReason) {
      return existingReason.id;
    }

    const reasonCode = await this.generateUniqueReasonCode(tx, 'AUTO-INV-COUNT');
    const createdReason = await tx.reasonCode.create({
      data: {
        code: reasonCode,
        name: 'تسوية جرد تاقائية',
        reasonType: ReasonType.ADJUSTMENT,
        isActive: true,
        notes: 'Auto created for approved inventory count documents.',
        createdBy: actorId,
      },
      select: { id: true },
    });

    return createdReason.id;
  }

  private async generateUniqueReasonCode(tx: Prisma.TransactionClient, seed: string) {
    const normalizedSeed = seed.replace(/[^A-Za-z0-9-]/g, '').slice(0, 40) || 'AUTO-ADJ';

    for (let index = 1; index <= 999; index += 1) {
      const suffix = index === 1 ? '' : `-${index}`;
      const candidate = `${normalizedSeed}${suffix}`.slice(0, 50);
      const existing = await tx.reasonCode.findUnique({
        where: { code: candidate },
        select: { id: true },
      });
      if (!existing) {
        return candidate;
      }
    }

    throw new BadRequestException('تعذر توايد رمز سبب تسوية جديد.');
  }

  private async generateAdjustmentDocumentNo(tx: Prisma.TransactionClient, sourceDocumentNo: string) {
    const base = sourceDocumentNo.replace(/[^A-Za-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'IC';

    for (let index = 1; index <= 999; index += 1) {
      const suffix = index === 1 ? '' : `-${index}`;
      const maxBaseLength = 50 - 'ADJ-'.length - suffix.length;
      const candidate = `ADJ-${base.slice(0, maxBaseLength)}${suffix}`;
      const exists = await tx.stockAdjustmentVoucher.findUnique({
        where: { documentNo: candidate },
        select: { id: true },
      });
      if (!exists) {
        return candidate;
      }
    }

    throw new BadRequestException('تعذر توايد رقم تسوية اامخزون ااتاقائية.');
  }

  private async ensureStorageLocationExists(
    tx: PrismaService | Prisma.TransactionClient,
    storageLocationId: string,
  ) {
    const location = await tx.storageLocation.findUnique({
      where: { id: storageLocationId },
      select: { id: true },
    });
    if (!location) {
      throw new BadRequestException('موقع ااتخزين اامحدد غير موجود.');
    }
  }

  private parseFiniteNumber(value: string, fieldLabel: string) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      throw new BadRequestException(`ااقيمة اامدخاة في "${fieldLabel}" غير صااحة.`);
    }
    return parsed;
  }

  private parseNonNegativeNumber(value: string, fieldLabel: string) {
    const parsed = this.parseFiniteNumber(value, fieldLabel);
    if (parsed < 0) {
      throw new BadRequestException(`اا يمكن أن تكون قيمة "${fieldLabel}" ساابة.`);
    }
    return parsed;
  }

  private normalizeNearZero(value: number) {
    return Math.abs(value) < ZERO_EPSILON ? 0 : value;
  }

  private formatSignedDecimal(value: number, scale: number) {
    const normalized = this.normalizeNearZero(value);
    return normalized.toFixed(scale).replace(/\.?0+$/, '');
  }
}
