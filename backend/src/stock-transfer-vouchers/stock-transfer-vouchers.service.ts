import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DocumentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import { toDate } from '../common/utils/date.util';
import { PostingService } from '../posting/posting.service';
import {
  CreateStockTransferVoucherDto,
  QueryStockTransferVouchersDto,
  UpdateStockTransferVoucherDto,
} from './stock-transfer-vouchers.dto';

@Injectable()
export class StockTransferVouchersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly postingService: PostingService,
  ) {}

  async create(dto: CreateStockTransferVoucherDto) {
    if (dto.sourceLocationId === dto.destinationLocationId) {
      throw new BadRequestException('Source and destination locations must be different.');
    }

    return this.prisma.$transaction(async (tx) => {
      const header = await tx.stockTransferVoucher.create({
        data: {
          documentNo: dto.documentNo,
          documentDate: toDate(dto.documentDate),
          postingDate: toDate(dto.postingDate),
          status: DocumentStatus.DRAFT,
          transferPurpose: dto.transferPurpose,
          distributionTripId: dto.distributionTripId,
          sourceLocationId: dto.sourceLocationId,
          destinationLocationId: dto.destinationLocationId,
          reasonCodeId: dto.reasonCodeId,
          notes: dto.notes,
          createdBy: dto.createdBy,
        },
      });

      await tx.stockTransferLine.createMany({
        data: dto.lines.map((line, index) => ({
          stockTransferVoucherId: header.id,
          lineNo: index + 1,
          productId: line.productId,
          unitId: line.unitId,
          qty: line.qty,
          createdBy: dto.createdBy,
        })),
      });

      return this.findOneWithLines(tx, header.id);
    });
  }

  async findAll(query: QueryStockTransferVouchersDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.StockTransferVoucherWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.transferPurpose ? { transferPurpose: query.transferPurpose } : {}),
      ...(query.distributionTripId ? { distributionTripId: query.distributionTripId } : {}),
      ...(query.search
        ? { documentNo: { contains: query.search } }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.stockTransferVoucher.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.stockTransferVoucher.count({ where }),
    ]);

    const sourceLocationIds = Array.from(
      new Set(data.map((item) => item.sourceLocationId).filter((id): id is string => Boolean(id))),
    );
    const destinationLocationIds = Array.from(
      new Set(data.map((item) => item.destinationLocationId).filter((id): id is string => Boolean(id))),
    );
    const distributionTripIds = Array.from(
      new Set(data.map((item) => item.distributionTripId).filter((id): id is string => Boolean(id))),
    );

    const [locations, trips] = await Promise.all([
      sourceLocationIds.length || destinationLocationIds.length
        ? this.prisma.storageLocation.findMany({
            where: { id: { in: [...new Set([...sourceLocationIds, ...destinationLocationIds])] } },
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
    const tripMap = new Map(trips.map((item) => [item.id, item.documentNo]));

    const enrichedData = data.map((item) => ({
      ...item,
      sourceLocationName: locationMap.get(item.sourceLocationId) ?? null,
      destinationLocationName: locationMap.get(item.destinationLocationId) ?? null,
      distributionTripNo: item.distributionTripId ? tripMap.get(item.distributionTripId) ?? null : null,
    }));

    return toPaginatedResult(enrichedData, total, page, pageSize);
  }

  async findOne(id: string) {
    return this.findOneWithLines(this.prisma, id);
  }

  async update(id: string, dto: UpdateStockTransferVoucherDto) {
    const voucher = await this.findOne(id);
    if (
      voucher.header.status === DocumentStatus.APPROVED ||
      voucher.header.status === DocumentStatus.CANCELLED
    ) {
      throw new BadRequestException('Approved/cancelled transfer vouchers cannot be updated.');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.stockTransferVoucher.update({
        where: { id },
        data: {
          documentNo: dto.documentNo,
          documentDate: dto.documentDate ? toDate(dto.documentDate) : undefined,
          postingDate: dto.postingDate ? toDate(dto.postingDate) : undefined,
          transferPurpose: dto.transferPurpose,
          distributionTripId: dto.distributionTripId,
          sourceLocationId: dto.sourceLocationId,
          destinationLocationId: dto.destinationLocationId,
          reasonCodeId: dto.reasonCodeId,
          notes: dto.notes,
          updatedBy: dto.updatedBy,
        },
      });

      if (dto.lines) {
        await tx.stockTransferLine.deleteMany({ where: { stockTransferVoucherId: id } });
        await tx.stockTransferLine.createMany({
          data: dto.lines.map((line, index) => ({
            stockTransferVoucherId: id,
            lineNo: index + 1,
            productId: line.productId,
            unitId: line.unitId,
            qty: line.qty,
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
      await tx.stockTransferVoucher.update({
        where: { id },
        data: {
          status: DocumentStatus.APPROVED,
          approvedAt: new Date(),
          approvedBy,
        },
      });

      await this.postingService.postStockTransfer(tx as never, voucher.header, voucher.lines);
      return this.findOneWithLines(tx, id);
    });
  }

  async cancel(id: string, cancelledBy?: string) {
    const voucher = await this.findOne(id);
    return this.prisma.$transaction(async (tx) => {
      if (voucher.header.status === DocumentStatus.APPROVED) {
        await this.postingService.postStockTransfer(tx as never, voucher.header, voucher.lines, true);
        await this.postingService.markEntriesReversed(tx as never, 'StockTransferVoucher', id);
      }

      await tx.stockTransferVoucher.update({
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
    const header = await client.stockTransferVoucher.findUnique({ where: { id } });
    if (!header || header.deletedAt) {
      throw new NotFoundException('Stock transfer voucher not found.');
    }

    const lines = await client.stockTransferLine.findMany({
      where: { stockTransferVoucherId: id },
      orderBy: { lineNo: 'asc' },
    });

    return { header, lines };
  }
}
