import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DocumentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import { toDate } from '../common/utils/date.util';
import { PostingService } from '../posting/posting.service';
import {
  CreateStockAdjustmentVoucherDto,
  QueryStockAdjustmentVouchersDto,
  UpdateStockAdjustmentVoucherDto,
} from './stock-adjustment-vouchers.dto';

@Injectable()
export class StockAdjustmentVouchersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly postingService: PostingService,
  ) {}

  async create(dto: CreateStockAdjustmentVoucherDto) {
    return this.prisma.$transaction(async (tx) => {
      const header = await tx.stockAdjustmentVoucher.create({
        data: {
          documentNo: dto.documentNo,
          documentDate: toDate(dto.documentDate),
          postingDate: toDate(dto.postingDate),
          status: DocumentStatus.DRAFT,
          storageLocationId: dto.storageLocationId,
          distributionTripId: dto.distributionTripId,
          reasonCodeId: dto.reasonCodeId,
          notes: dto.notes,
          createdBy: dto.createdBy,
        },
      });

      await tx.stockAdjustmentLine.createMany({
        data: dto.lines.map((line, index) => ({
          stockAdjustmentVoucherId: header.id,
          lineNo: index + 1,
          productId: line.productId,
          unitId: line.unitId,
          adjustmentDirection: line.adjustmentDirection,
          qty: line.qty,
          unitCost: line.unitCost,
          lineValue: line.unitCost ? (Number(line.unitCost) * Number(line.qty)).toString() : null,
          createdBy: dto.createdBy,
        })),
      });

      return this.findOneWithLines(tx, header.id);
    });
  }

  async findAll(query: QueryStockAdjustmentVouchersDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.StockAdjustmentVoucherWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? { documentNo: { contains: query.search } }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.stockAdjustmentVoucher.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.stockAdjustmentVoucher.count({ where }),
    ]);

    const locationIds = Array.from(
      new Set(data.map((item) => item.storageLocationId).filter((id): id is string => Boolean(id))),
    );
    const reasonIds = Array.from(
      new Set(data.map((item) => item.reasonCodeId).filter((id): id is string => Boolean(id))),
    );
    const distributionTripIds = Array.from(
      new Set(data.map((item) => item.distributionTripId).filter((id): id is string => Boolean(id))),
    );

    const [locations, reasons, trips] = await Promise.all([
      locationIds.length
        ? this.prisma.storageLocation.findMany({
            where: { id: { in: locationIds } },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve([]),
      reasonIds.length
        ? this.prisma.reasonCode.findMany({
            where: { id: { in: reasonIds } },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve([]),
      distributionTripIds.length
        ? this.prisma.distributionTrip.findMany({
            where: { id: { in: distributionTripIds } },
            select: { id: true, documentNo: true },
          })
        : Promise.resolve([]),
    ]);

    const locationMap = new Map(
      locations.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );
    const reasonMap = new Map(
      reasons.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );
    const tripMap = new Map(trips.map((item) => [item.id, item.documentNo]));

    const enrichedData = data.map((item) => ({
      ...item,
      storageLocationName: locationMap.get(item.storageLocationId) ?? null,
      reasonCodeName: reasonMap.get(item.reasonCodeId) ?? null,
      distributionTripNo: item.distributionTripId ? tripMap.get(item.distributionTripId) ?? null : null,
    }));

    return toPaginatedResult(enrichedData, total, page, pageSize);
  }

  async findOne(id: string) {
    return this.findOneWithLines(this.prisma, id);
  }

  async update(id: string, dto: UpdateStockAdjustmentVoucherDto) {
    const voucher = await this.findOne(id);
    if (
      voucher.header.status === DocumentStatus.APPROVED ||
      voucher.header.status === DocumentStatus.CANCELLED
    ) {
      throw new BadRequestException('Approved/cancelled stock adjustments cannot be updated.');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.stockAdjustmentVoucher.update({
        where: { id },
        data: {
          documentNo: dto.documentNo,
          documentDate: dto.documentDate ? toDate(dto.documentDate) : undefined,
          postingDate: dto.postingDate ? toDate(dto.postingDate) : undefined,
          storageLocationId: dto.storageLocationId,
          distributionTripId: dto.distributionTripId,
          reasonCodeId: dto.reasonCodeId,
          notes: dto.notes,
          updatedBy: dto.updatedBy,
        },
      });

      if (dto.lines) {
        await tx.stockAdjustmentLine.deleteMany({ where: { stockAdjustmentVoucherId: id } });
        await tx.stockAdjustmentLine.createMany({
          data: dto.lines.map((line, index) => ({
            stockAdjustmentVoucherId: id,
            lineNo: index + 1,
            productId: line.productId,
            unitId: line.unitId,
            adjustmentDirection: line.adjustmentDirection,
            qty: line.qty,
            unitCost: line.unitCost,
            lineValue: line.unitCost ? (Number(line.unitCost) * Number(line.qty)).toString() : null,
            createdBy: dto.updatedBy,
          })),
        });
      }

      return this.findOneWithLines(tx, id);
    });
  }

  async approve(id: string, approvedBy?: string) {
    const voucher = await this.findOne(id);
    return this.prisma.$transaction(async (tx) => {
      await tx.stockAdjustmentVoucher.update({
        where: { id },
        data: {
          status: DocumentStatus.APPROVED,
          approvedAt: new Date(),
          approvedBy,
        },
      });

      await this.postingService.postStockAdjustment(tx as never, voucher.header, voucher.lines);
      return this.findOneWithLines(tx, id);
    });
  }

  async cancel(id: string, cancelledBy?: string) {
    const voucher = await this.findOne(id);
    return this.prisma.$transaction(async (tx) => {
      if (voucher.header.status === DocumentStatus.APPROVED) {
        await this.postingService.postStockAdjustment(tx as never, voucher.header, voucher.lines, true);
        await this.postingService.markEntriesReversed(tx as never, 'StockAdjustmentVoucher', id);
      }

      await tx.stockAdjustmentVoucher.update({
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
    const header = await client.stockAdjustmentVoucher.findUnique({ where: { id } });
    if (!header || header.deletedAt) {
      throw new NotFoundException('Stock adjustment voucher not found.');
    }

    const lines = await client.stockAdjustmentLine.findMany({
      where: { stockAdjustmentVoucherId: id },
      orderBy: { lineNo: 'asc' },
    });

    return { header, lines };
  }
}
