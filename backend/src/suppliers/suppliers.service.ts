import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import {
  archiveDeletedUniqueIdentifiers,
  archiveUniqueIdentifier,
} from '../common/utils/archive-unique-identifier.util';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { QuerySuppliersDto } from './dto/query-suppliers.dto';

@Injectable()
export class SuppliersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateSupplierDto) {
    await archiveDeletedUniqueIdentifiers(this.prisma.supplier, [
      { field: 'code', value: dto.code, maxLength: 50 },
    ]);
    const existing = await this.prisma.supplier.findFirst({
      where: { code: dto.code, deletedAt: null },
    });

    if (existing) {
      throw new ConflictException('Supplier code already exists.');
    }

    return this.prisma.supplier.create({
      data: { ...dto },
    });
  }

  async findAll(query: QuerySuppliersDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.SupplierWhereInput = {
      ...(query.includeDeleted ? {} : { deletedAt: null }),
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.search
        ? {
            OR: [
              { code: { contains: query.search } },
              { name: { contains: query.search } },
              { mobile: { contains: query.search } },
              { phone: { contains: query.search } },
            ],
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.supplier.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.supplier.count({ where }),
    ]);

    const balances = await this.prisma.supplierBalance.findMany({
      where: { supplierId: { in: data.map((item) => item.id) } },
    });

    const balanceMap = new Map(
      balances.map((item) => [item.supplierId, item.outstandingAmount]),
    );

    return toPaginatedResult(
      data.map((item) => ({
        ...item,
        outstandingAmount: balanceMap.get(item.id) ?? 0,
      })),
      total,
      page,
      pageSize,
    );
  }

  async findOne(id: string) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id } });
    if (!supplier || supplier.deletedAt) {
      throw new NotFoundException('Supplier not found.');
    }

    const [balance, purchaseInvoices, paymentVouchers] = await this.prisma.$transaction([
      this.prisma.supplierBalance.findUnique({
        where: { supplierId: id },
      }),
      this.prisma.purchaseInvoice.findMany({
        where: { supplierId: id, deletedAt: null },
        orderBy: { documentDate: 'desc' },
        select: {
          id: true,
          documentNo: true,
          documentDate: true,
          status: true,
          paymentStatus: true,
          totalAmount: true,
          settledAmount: true,
          outstandingAmount: true,
        },
      }),
      this.prisma.supplierPaymentVoucher.findMany({
        where: { supplierId: id, deletedAt: null },
        orderBy: { documentDate: 'desc' },
        select: {
          id: true,
          documentNo: true,
          documentDate: true,
          status: true,
          totalAmount: true,
          allocatedAmount: true,
          unallocatedAmount: true,
        },
      }),
    ]);

    return {
      ...supplier,
      outstandingAmount: balance?.outstandingAmount ?? 0,
      relatedSections: [
        {
          title: 'فواتير الشراء',
          rows: purchaseInvoices.map((invoice) => ({
            documentNo: invoice.documentNo,
            documentDate: invoice.documentDate,
            status: invoice.status,
            paymentStatus: invoice.paymentStatus,
            totalAmount: invoice.totalAmount,
            settledAmount: invoice.settledAmount,
            outstandingAmount: invoice.outstandingAmount,
            detailUrl: `/transactions/purchase-invoices/${invoice.id}`,
          })),
        },
        {
          title: 'سندات دفع المورد',
          rows: paymentVouchers.map((voucher) => ({
            documentNo: voucher.documentNo,
            documentDate: voucher.documentDate,
            status: voucher.status,
            totalAmount: voucher.totalAmount,
            allocatedAmount: voucher.allocatedAmount,
            unallocatedAmount: voucher.unallocatedAmount,
            detailUrl: `/transactions/supplier-payment-vouchers/${voucher.id}`,
          })),
        },
      ],
    };
  }

  async update(id: string, dto: UpdateSupplierDto) {
    await this.findOne(id);
    return this.prisma.supplier.update({
      where: { id },
      data: dto,
    });
  }

  async remove(id: string) {
    const supplier = await this.findOne(id);
    return this.prisma.supplier.update({
      where: { id },
      data: { code: archiveUniqueIdentifier(supplier.code, 50), deletedAt: new Date() },
    });
  }
}
