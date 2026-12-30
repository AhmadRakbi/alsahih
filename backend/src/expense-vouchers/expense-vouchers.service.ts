import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DocumentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import { toDate } from '../common/utils/date.util';
import { PostingService } from '../posting/posting.service';
import {
  CreateExpenseVoucherDto,
  QueryExpenseVouchersDto,
  UpdateExpenseVoucherDto,
} from './expense-vouchers.dto';

@Injectable()
export class ExpenseVouchersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly postingService: PostingService,
  ) {}

  async create(dto: CreateExpenseVoucherDto) {
    return this.prisma.expenseVoucher.create({
      data: {
        documentNo: dto.documentNo,
        documentDate: toDate(dto.documentDate),
        postingDate: toDate(dto.postingDate),
        status: DocumentStatus.DRAFT,
        cashHolderId: dto.cashHolderId,
        paymentMethodId: dto.paymentMethodId,
        referenceNo: dto.referenceNo,
        beneficiaryName: dto.beneficiaryName,
        expenseCategory: dto.expenseCategory,
        totalAmount: dto.totalAmount,
        notes: dto.notes,
        createdBy: dto.createdBy,
      },
    });
  }

  async findAll(query: QueryExpenseVouchersDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.ExpenseVoucherWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.cashHolderId ? { cashHolderId: query.cashHolderId } : {}),
      ...(query.paymentMethodId ? { paymentMethodId: query.paymentMethodId } : {}),
      ...(query.search
        ? {
            OR: [
              { documentNo: { contains: query.search } },
              { referenceNo: { contains: query.search } },
              { beneficiaryName: { contains: query.search } },
              { expenseCategory: { contains: query.search } },
              { notes: { contains: query.search } },
            ],
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.expenseVoucher.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.expenseVoucher.count({ where }),
    ]);

    const cashHolderIds = Array.from(
      new Set(data.map((item) => item.cashHolderId).filter((id): id is string => Boolean(id))),
    );
    const paymentMethodIds = Array.from(
      new Set(data.map((item) => item.paymentMethodId).filter((id): id is string => Boolean(id))),
    );

    const [cashHolders, paymentMethods] = await Promise.all([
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

    const cashHolderMap = new Map(
      cashHolders.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );
    const paymentMethodMap = new Map(
      paymentMethods.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );

    const enrichedData = data.map((item) => ({
      ...item,
      cashHolderName: cashHolderMap.get(item.cashHolderId) ?? null,
      paymentMethodName: paymentMethodMap.get(item.paymentMethodId) ?? null,
    }));

    return toPaginatedResult(enrichedData, total, page, pageSize);
  }

  async findOne(id: string) {
    const voucher = await this.prisma.expenseVoucher.findUnique({ where: { id } });
    if (!voucher || voucher.deletedAt) {
      throw new NotFoundException('Expense voucher not found.');
    }

    return voucher;
  }

  async update(id: string, dto: UpdateExpenseVoucherDto) {
    const voucher = await this.findOne(id);
    if (voucher.status === DocumentStatus.APPROVED || voucher.status === DocumentStatus.CANCELLED) {
      throw new BadRequestException('Approved/cancelled expense vouchers cannot be updated.');
    }

    return this.prisma.expenseVoucher.update({
      where: { id },
      data: {
        documentNo: dto.documentNo,
        documentDate: dto.documentDate ? toDate(dto.documentDate) : undefined,
        postingDate: dto.postingDate ? toDate(dto.postingDate) : undefined,
        cashHolderId: dto.cashHolderId,
        paymentMethodId: dto.paymentMethodId,
        referenceNo: dto.referenceNo,
        beneficiaryName: dto.beneficiaryName,
        expenseCategory: dto.expenseCategory,
        totalAmount: dto.totalAmount,
        notes: dto.notes,
        updatedBy: dto.updatedBy,
      },
    });
  }

  async approve(id: string, approvedBy?: string) {
    const voucher = await this.findOne(id);

    if (voucher.status === DocumentStatus.APPROVED) {
      throw new BadRequestException('Expense voucher already approved.');
    }

    if (voucher.status === DocumentStatus.CANCELLED) {
      throw new BadRequestException('Cancelled expense vouchers cannot be approved.');
    }

    return this.prisma.$transaction(async (tx) => {
      const updatedVoucher = await tx.expenseVoucher.update({
        where: { id },
        data: {
          status: DocumentStatus.APPROVED,
          approvedAt: new Date(),
          approvedBy,
        },
      });

      await this.postingService.postExpense(tx as never, updatedVoucher);

      return updatedVoucher;
    });
  }

  async cancel(id: string, cancelledBy?: string) {
    const voucher = await this.findOne(id);

    return this.prisma.$transaction(async (tx) => {
      if (voucher.status === DocumentStatus.APPROVED) {
        await this.postingService.postExpense(tx as never, voucher, true);
        await this.postingService.markEntriesReversed(tx as never, 'ExpenseVoucher', id);
      }

      return tx.expenseVoucher.update({
        where: { id },
        data: {
          status: DocumentStatus.CANCELLED,
          cancelledAt: new Date(),
          cancelledBy,
        },
      });
    });
  }
}
