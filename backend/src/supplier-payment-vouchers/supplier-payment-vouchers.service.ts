import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AllocationStatus, DocumentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import { toDate } from '../common/utils/date.util';
import { PostingService } from '../posting/posting.service';
import {
  CreateSupplierPaymentVoucherDto,
  QuerySupplierPaymentVouchersDto,
  UpdateSupplierPaymentVoucherDto,
} from './supplier-payment-vouchers.dto';

@Injectable()
export class SupplierPaymentVouchersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly postingService: PostingService,
  ) {}

  async create(dto: CreateSupplierPaymentVoucherDto) {
    return this.prisma.$transaction(async (tx) => {
      const voucher = await tx.supplierPaymentVoucher.create({
        data: {
          documentNo: dto.documentNo,
          documentDate: toDate(dto.documentDate),
          postingDate: toDate(dto.postingDate),
          status: DocumentStatus.DRAFT,
          supplierId: dto.supplierId,
          cashHolderId: dto.cashHolderId,
          paymentMethodId: dto.paymentMethodId,
          referenceNo: dto.referenceNo,
          totalAmount: dto.totalAmount,
          allocatedAmount:
            dto.allocations?.reduce((sum, item) => sum + Number(item.allocatedAmount), 0).toString() ??
            '0',
          unallocatedAmount: (
            Number(dto.totalAmount) -
            (dto.allocations?.reduce((sum, item) => sum + Number(item.allocatedAmount), 0) ?? 0)
          ).toString(),
          notes: dto.notes,
          createdBy: dto.createdBy,
        },
      });

      if (dto.allocations?.length) {
        await tx.supplierPaymentAllocation.createMany({
          data: dto.allocations.map((item) => ({
            supplierPaymentVoucherId: voucher.id,
            purchaseInvoiceId: item.purchaseInvoiceId,
            allocatedAmount: item.allocatedAmount,
            allocationStatus: AllocationStatus.ALLOCATED,
            createdBy: dto.createdBy,
          })),
        });
      }

      return this.findOneWithAllocations(tx, voucher.id);
    });
  }

  async findAll(query: QuerySupplierPaymentVouchersDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.SupplierPaymentVoucherWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.search
        ? {
            OR: [
              { documentNo: { contains: query.search } },
              { referenceNo: { contains: query.search } },
            ],
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.supplierPaymentVoucher.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.supplierPaymentVoucher.count({ where }),
    ]);

    const supplierIds = Array.from(
      new Set(data.map((item) => item.supplierId).filter((id): id is string => Boolean(id))),
    );
    const cashHolderIds = Array.from(
      new Set(data.map((item) => item.cashHolderId).filter((id): id is string => Boolean(id))),
    );
    const paymentMethodIds = Array.from(
      new Set(data.map((item) => item.paymentMethodId).filter((id): id is string => Boolean(id))),
    );

    const [suppliers, cashHolders, paymentMethods] = await Promise.all([
      supplierIds.length
        ? this.prisma.supplier.findMany({
            where: { id: { in: supplierIds } },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve([]),
      cashHolderIds.length
        ? this.prisma.cashHolder.findMany({
            where: { id: { in: cashHolderIds } },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve([]),
      paymentMethodIds.length
        ? this.prisma.paymentMethod.findMany({
            where: { id: { in: paymentMethodIds } },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve([]),
    ]);

    const supplierMap = new Map(
      suppliers.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );
    const cashHolderMap = new Map(
      cashHolders.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );
    const paymentMethodMap = new Map(
      paymentMethods.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );

    const enrichedData = data.map((item) => ({
      ...item,
      supplierName: supplierMap.get(item.supplierId) ?? null,
      cashHolderName: cashHolderMap.get(item.cashHolderId) ?? null,
      paymentMethodName: paymentMethodMap.get(item.paymentMethodId) ?? null,
    }));

    return toPaginatedResult(enrichedData, total, page, pageSize);
  }

  async findOne(id: string) {
    return this.findOneWithAllocations(this.prisma, id);
  }

  async update(id: string, dto: UpdateSupplierPaymentVoucherDto) {
    const voucher = await this.findOne(id);
    if (
      voucher.header.status === DocumentStatus.APPROVED ||
      voucher.header.status === DocumentStatus.CANCELLED
    ) {
      throw new BadRequestException('Approved/cancelled vouchers cannot be updated.');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.supplierPaymentVoucher.update({
        where: { id },
        data: {
          documentNo: dto.documentNo,
          documentDate: dto.documentDate ? toDate(dto.documentDate) : undefined,
          postingDate: dto.postingDate ? toDate(dto.postingDate) : undefined,
          supplierId: dto.supplierId,
          cashHolderId: dto.cashHolderId,
          paymentMethodId: dto.paymentMethodId,
          referenceNo: dto.referenceNo,
          totalAmount: dto.totalAmount,
          allocatedAmount:
            dto.allocations?.reduce((sum, item) => sum + Number(item.allocatedAmount), 0).toString(),
          unallocatedAmount:
            dto.totalAmount && dto.allocations
              ? (
                  Number(dto.totalAmount) -
                  dto.allocations.reduce((sum, item) => sum + Number(item.allocatedAmount), 0)
                ).toString()
              : undefined,
          notes: dto.notes,
          updatedBy: dto.updatedBy,
        },
      });

      if (dto.allocations) {
        await tx.supplierPaymentAllocation.deleteMany({
          where: { supplierPaymentVoucherId: id },
        });
        await tx.supplierPaymentAllocation.createMany({
          data: dto.allocations.map((item) => ({
            supplierPaymentVoucherId: id,
            purchaseInvoiceId: item.purchaseInvoiceId,
            allocatedAmount: item.allocatedAmount,
            allocationStatus: AllocationStatus.ALLOCATED,
            createdBy: dto.updatedBy,
          })),
        });
      }

      return this.findOneWithAllocations(tx, id);
    });
  }

  async approve(id: string, approvedBy?: string) {
    const voucher = await this.findOne(id);

    if (voucher.header.status === DocumentStatus.APPROVED) {
      throw new BadRequestException('Supplier payment voucher already approved.');
    }

    if (voucher.header.status === DocumentStatus.CANCELLED) {
      throw new BadRequestException('Cancelled supplier payment vouchers cannot be approved.');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.supplierPaymentVoucher.update({
        where: { id },
        data: {
          status: DocumentStatus.APPROVED,
          approvedAt: new Date(),
          approvedBy,
        },
      });

      await this.postingService.postSupplierPayment(tx as never, voucher.header);

      for (const allocation of voucher.allocations) {
        await this.postingService.recomputePurchaseInvoicePayment(tx as never, allocation.purchaseInvoiceId);
      }

      return this.findOneWithAllocations(tx, id);
    });
  }

  async cancel(id: string, cancelledBy?: string) {
    const voucher = await this.findOne(id);

    return this.prisma.$transaction(async (tx) => {
      if (voucher.header.status === DocumentStatus.APPROVED) {
        await this.postingService.postSupplierPayment(tx as never, voucher.header, true);
        await this.postingService.markEntriesReversed(tx as never, 'SupplierPaymentVoucher', id);
      }

      await tx.supplierPaymentVoucher.update({
        where: { id },
        data: {
          status: DocumentStatus.CANCELLED,
          cancelledAt: new Date(),
          cancelledBy,
        },
      });

      for (const allocation of voucher.allocations) {
        await this.postingService.recomputePurchaseInvoicePayment(tx as never, allocation.purchaseInvoiceId);
      }

      return this.findOneWithAllocations(tx, id);
    });
  }

  private async findOneWithAllocations(
    client: PrismaService | Prisma.TransactionClient,
    id: string,
  ) {
    const header = await client.supplierPaymentVoucher.findUnique({ where: { id } });
    if (!header || header.deletedAt) {
      throw new NotFoundException('Supplier payment voucher not found.');
    }

    const allocations = await client.supplierPaymentAllocation.findMany({
      where: { supplierPaymentVoucherId: id },
    });

    return { header, allocations };
  }
}
