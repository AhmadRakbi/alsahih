import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DocumentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import { toDate } from '../common/utils/date.util';
import { PostingService } from '../posting/posting.service';
import {
  CreateSalesReturnVoucherDto,
  QuerySalesReturnVouchersDto,
  UpdateSalesReturnVoucherDto,
} from './sales-return-vouchers.dto';

type PreparedSalesReturnLine = {
  sourceSalesInvoiceLineId: string;
  productId: string;
  unitId: string;
  qty: string;
  unitPrice: string;
  lineTotal: string;
  reasonCodeId?: string;
};

@Injectable()
export class SalesReturnVouchersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly postingService: PostingService,
  ) {}

  async create(dto: CreateSalesReturnVoucherDto) {
    return this.prisma.$transaction(async (tx) => {
      const prepared = await this.prepareSalesReturn(tx, dto);

      const header = await tx.salesReturnVoucher.create({
        data: {
          documentNo: dto.documentNo,
          documentDate: toDate(dto.documentDate),
          postingDate: toDate(dto.postingDate),
          status: DocumentStatus.DRAFT,
          customerId: prepared.sourceInvoice.customerId,
          distributionTripId: dto.distributionTripId ?? prepared.sourceInvoice.distributionTripId,
          sourceSalesInvoiceId: prepared.sourceInvoice.id,
          returnLocationId: dto.returnLocationId,
          reasonCodeId: dto.reasonCodeId,
          totalAmount: prepared.totalAmount,
          cashRefundAmount: prepared.cashRefundAmount,
          creditAmount: prepared.creditAmount,
          notes: dto.notes,
          createdBy: dto.createdBy,
        },
      });

      await tx.salesReturnLine.createMany({
        data: prepared.lines.map((line, index) => ({
          salesReturnVoucherId: header.id,
          lineNo: index + 1,
          sourceSalesInvoiceLineId: line.sourceSalesInvoiceLineId,
          productId: line.productId,
          unitId: line.unitId,
          qty: line.qty,
          unitPrice: line.unitPrice,
          lineTotal: line.lineTotal,
          reasonCodeId: line.reasonCodeId,
          createdBy: dto.createdBy,
        })),
      });

      return this.findOneWithLines(tx, header.id);
    });
  }

  async findAll(query: QuerySalesReturnVouchersDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.SalesReturnVoucherWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.search
        ? { documentNo: { contains: query.search } }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.salesReturnVoucher.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.salesReturnVoucher.count({ where }),
    ]);

    const customerIds = Array.from(
      new Set(data.map((item) => item.customerId).filter((id): id is string => Boolean(id))),
    );
    const sourceInvoiceIds = Array.from(
      new Set(data.map((item) => item.sourceSalesInvoiceId).filter((id): id is string => Boolean(id))),
    );
    const returnLocationIds = Array.from(
      new Set(data.map((item) => item.returnLocationId).filter((id): id is string => Boolean(id))),
    );

    const [customers, sourceInvoices, returnLocations] = await Promise.all([
      customerIds.length
        ? this.prisma.customer.findMany({
            where: { id: { in: customerIds } },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve([]),
      sourceInvoiceIds.length
        ? this.prisma.salesInvoice.findMany({
            where: { id: { in: sourceInvoiceIds } },
            select: { id: true, documentNo: true },
          })
        : Promise.resolve([]),
      returnLocationIds.length
        ? this.prisma.storageLocation.findMany({
            where: { id: { in: returnLocationIds } },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve([]),
    ]);

    const customerMap = new Map(
      customers.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );
    const sourceInvoiceMap = new Map(sourceInvoices.map((item) => [item.id, item.documentNo]));
    const returnLocationMap = new Map(
      returnLocations.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );

    const enrichedData = data.map((item) => ({
      ...item,
      customerName: customerMap.get(item.customerId) ?? null,
      sourceSalesInvoiceNo: sourceInvoiceMap.get(item.sourceSalesInvoiceId) ?? null,
      returnLocationName: returnLocationMap.get(item.returnLocationId) ?? null,
    }));

    return toPaginatedResult(enrichedData, total, page, pageSize);
  }

  async findOne(id: string) {
    return this.findOneWithLines(this.prisma, id);
  }

  async update(id: string, dto: UpdateSalesReturnVoucherDto) {
    const voucher = await this.findOne(id);
    if (
      voucher.header.status === DocumentStatus.APPROVED ||
      voucher.header.status === DocumentStatus.CANCELLED
    ) {
      throw new BadRequestException('Approved/cancelled sales returns cannot be updated.');
    }

    return this.prisma.$transaction(async (tx) => {
      const effectiveDto = this.buildEffectiveUpdateDto(voucher, dto);
      const prepared = await this.prepareSalesReturn(tx, effectiveDto, id);

      await tx.salesReturnVoucher.update({
        where: { id },
        data: {
          documentNo: effectiveDto.documentNo,
          documentDate: toDate(effectiveDto.documentDate),
          postingDate: toDate(effectiveDto.postingDate),
          customerId: prepared.sourceInvoice.customerId,
          distributionTripId: effectiveDto.distributionTripId ?? prepared.sourceInvoice.distributionTripId,
          sourceSalesInvoiceId: prepared.sourceInvoice.id,
          returnLocationId: effectiveDto.returnLocationId,
          reasonCodeId: effectiveDto.reasonCodeId,
          totalAmount: prepared.totalAmount,
          cashRefundAmount: prepared.cashRefundAmount,
          creditAmount: prepared.creditAmount,
          notes: effectiveDto.notes,
          updatedBy: dto.updatedBy,
        },
      });

      await tx.salesReturnLine.deleteMany({ where: { salesReturnVoucherId: id } });
      await tx.salesReturnLine.createMany({
        data: prepared.lines.map((line, index) => ({
          salesReturnVoucherId: id,
          lineNo: index + 1,
          sourceSalesInvoiceLineId: line.sourceSalesInvoiceLineId,
          productId: line.productId,
          unitId: line.unitId,
          qty: line.qty,
          unitPrice: line.unitPrice,
          lineTotal: line.lineTotal,
          reasonCodeId: line.reasonCodeId,
          createdBy: dto.updatedBy,
        })),
      });

      return this.findOneWithLines(tx, id);
    });
  }

  async approve(id: string, approvedBy?: string) {
    const voucher = await this.findOne(id);
    return this.prisma.$transaction(async (tx) => {
      await tx.salesReturnVoucher.update({
        where: { id },
        data: {
          status: DocumentStatus.APPROVED,
          approvedAt: new Date(),
          approvedBy,
        },
      });

      await this.postingService.postSalesReturn(tx as never, voucher.header, voucher.lines);
      await this.postingService.recomputeSalesInvoicePayment(tx as never, voucher.header.sourceSalesInvoiceId);

      return this.findOneWithLines(tx, id);
    });
  }

  async cancel(id: string, cancelledBy?: string) {
    const voucher = await this.findOne(id);
    return this.prisma.$transaction(async (tx) => {
      if (voucher.header.status === DocumentStatus.APPROVED) {
        await this.postingService.postSalesReturn(tx as never, voucher.header, voucher.lines, true);
        await this.postingService.markEntriesReversed(tx as never, 'SalesReturnVoucher', id);
      }

      await tx.salesReturnVoucher.update({
        where: { id },
        data: {
          status: DocumentStatus.CANCELLED,
          cancelledAt: new Date(),
          cancelledBy,
        },
      });

      await this.postingService.recomputeSalesInvoicePayment(tx as never, voucher.header.sourceSalesInvoiceId);
      return this.findOneWithLines(tx, id);
    });
  }

  private async findOneWithLines(client: PrismaService | Prisma.TransactionClient, id: string) {
    const header = await client.salesReturnVoucher.findUnique({ where: { id } });
    if (!header || header.deletedAt) {
      throw new NotFoundException('Sales return voucher not found.');
    }

    const lines = await client.salesReturnLine.findMany({
      where: { salesReturnVoucherId: id },
      orderBy: { lineNo: 'asc' },
    });

    return { header, lines };
  }

  private buildEffectiveUpdateDto(
    voucher: Awaited<ReturnType<SalesReturnVouchersService['findOne']>>,
    dto: UpdateSalesReturnVoucherDto,
  ): CreateSalesReturnVoucherDto {
    return {
      documentNo: dto.documentNo ?? voucher.header.documentNo,
      documentDate: dto.documentDate ?? voucher.header.documentDate.toISOString(),
      postingDate: dto.postingDate ?? voucher.header.postingDate.toISOString(),
      customerId: dto.customerId ?? voucher.header.customerId,
      distributionTripId: dto.distributionTripId ?? voucher.header.distributionTripId ?? undefined,
      sourceSalesInvoiceId: dto.sourceSalesInvoiceId ?? voucher.header.sourceSalesInvoiceId,
      returnLocationId: dto.returnLocationId ?? voucher.header.returnLocationId,
      reasonCodeId: dto.reasonCodeId ?? voucher.header.reasonCodeId ?? undefined,
      totalAmount: dto.totalAmount ?? voucher.header.totalAmount.toString(),
      cashRefundAmount: dto.cashRefundAmount ?? voucher.header.cashRefundAmount.toString(),
      creditAmount: dto.creditAmount ?? voucher.header.creditAmount.toString(),
      notes: dto.notes ?? voucher.header.notes ?? undefined,
      createdBy: voucher.header.createdBy ?? undefined,
      lines:
        dto.lines ??
        voucher.lines.map((line) => ({
          sourceSalesInvoiceLineId: line.sourceSalesInvoiceLineId ?? '',
          productId: line.productId,
          unitId: line.unitId,
          qty: line.qty.toString(),
          unitPrice: line.unitPrice.toString(),
          reasonCodeId: line.reasonCodeId ?? undefined,
        })),
    };
  }

  private async prepareSalesReturn(
    tx: Prisma.TransactionClient,
    dto: Pick<
      CreateSalesReturnVoucherDto,
      'customerId' | 'sourceSalesInvoiceId' | 'cashRefundAmount' | 'lines'
    >,
    currentVoucherId?: string,
  ) {
    const sourceInvoice = await tx.salesInvoice.findUnique({
      where: { id: dto.sourceSalesInvoiceId },
    });
    if (!sourceInvoice || sourceInvoice.deletedAt) {
      throw new BadRequestException('Source sales invoice not found.');
    }
    if (sourceInvoice.status !== DocumentStatus.APPROVED) {
      throw new BadRequestException('Sales returns can only be created from approved sales invoices.');
    }
    if (sourceInvoice.customerId !== dto.customerId) {
      throw new BadRequestException('Sales return customer must match the source sales invoice customer.');
    }

    const sourceLines = await tx.salesInvoiceLine.findMany({
      where: { salesInvoiceId: sourceInvoice.id },
      orderBy: { lineNo: 'asc' },
    });
    const sourceLineById = new Map(sourceLines.map((line) => [line.id, line]));
    const requestedSourceLineIds = dto.lines
      .map((line) => line.sourceSalesInvoiceLineId?.trim())
      .filter((lineId): lineId is string => Boolean(lineId));

    if (requestedSourceLineIds.length === 0) {
      throw new BadRequestException('At least one source invoice line is required for sales return.');
    }
    if (new Set(requestedSourceLineIds).size !== requestedSourceLineIds.length) {
      throw new BadRequestException('Duplicate source invoice lines are not allowed in one sales return.');
    }

    const approvedReturnWhere: Prisma.SalesReturnVoucherWhereInput = {
      sourceSalesInvoiceId: sourceInvoice.id,
      status: DocumentStatus.APPROVED,
      deletedAt: null,
    };
    if (currentVoucherId) {
      approvedReturnWhere.id = { not: currentVoucherId };
    }

    const approvedReturns = await tx.salesReturnVoucher.findMany({
      where: approvedReturnWhere,
      select: { id: true },
    });
    const approvedReturnIds = approvedReturns.map((item) => item.id);
    const previouslyReturnedLines =
      approvedReturnIds.length > 0
        ? await tx.salesReturnLine.findMany({
            where: {
              salesReturnVoucherId: { in: approvedReturnIds },
              sourceSalesInvoiceLineId: { in: requestedSourceLineIds },
            },
            select: {
              sourceSalesInvoiceLineId: true,
              qty: true,
            },
          })
        : [];
    const returnedQtyBySourceLine = previouslyReturnedLines.reduce<Map<string, number>>((acc, line) => {
      if (!line.sourceSalesInvoiceLineId) {
        return acc;
      }

      acc.set(line.sourceSalesInvoiceLineId, (acc.get(line.sourceSalesInvoiceLineId) ?? 0) + Number(line.qty));
      return acc;
    }, new Map());

    const preparedLines: PreparedSalesReturnLine[] = dto.lines.map((inputLine) => {
      const sourceLineId = inputLine.sourceSalesInvoiceLineId?.trim();
      const sourceLine = sourceLineId ? sourceLineById.get(sourceLineId) : null;
      if (!sourceLineId || !sourceLine) {
        throw new BadRequestException('Sales return line must come from the selected source invoice.');
      }
      if (inputLine.productId !== sourceLine.productId || inputLine.unitId !== sourceLine.unitId) {
        throw new BadRequestException('Sales return line data does not match the source invoice line.');
      }

      const qty = Number(inputLine.qty);
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new BadRequestException('Sales return quantity must be greater than zero.');
      }

      const soldQty = Number(sourceLine.qty);
      const alreadyReturnedQty = returnedQtyBySourceLine.get(sourceLineId) ?? 0;
      const remainingQty = Math.max(soldQty - alreadyReturnedQty, 0);
      if (qty > remainingQty + 0.000001) {
        throw new BadRequestException(
          `Returned quantity cannot exceed the remaining quantity from the source invoice. Remaining: ${remainingQty}`,
        );
      }

      const unitPrice = Number(sourceLine.unitPrice);
      const lineTotal = roundMoney(qty * unitPrice);
      return {
        sourceSalesInvoiceLineId: sourceLineId,
        productId: sourceLine.productId,
        unitId: sourceLine.unitId,
        qty: roundQuantity(qty),
        unitPrice: sourceLine.unitPrice.toString(),
        lineTotal,
        reasonCodeId: inputLine.reasonCodeId,
      };
    });

    const totalAmount = roundMoney(
      preparedLines.reduce((sum, line) => sum + Number(line.lineTotal), 0),
    );
    const cashRefundNumber = Number(dto.cashRefundAmount ?? 0);
    if (!Number.isFinite(cashRefundNumber) || cashRefundNumber < 0) {
      throw new BadRequestException('Cash refund amount cannot be negative.');
    }
    if (cashRefundNumber > Number(totalAmount) + 0.000001) {
      throw new BadRequestException('Cash refund amount cannot exceed sales return total.');
    }

    const cashRefundAmount = roundMoney(cashRefundNumber);
    const creditAmount = roundMoney(Math.max(Number(totalAmount) - Number(cashRefundAmount), 0));

    return {
      sourceInvoice,
      lines: preparedLines,
      totalAmount,
      cashRefundAmount,
      creditAmount,
    };
  }
}

function roundMoney(value: number) {
  return (Math.round(value * 100) / 100).toFixed(2);
}

function roundQuantity(value: number) {
  return String(Math.round(value * 1_000_000) / 1_000_000);
}
