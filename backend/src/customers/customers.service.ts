import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import {
  archiveDeletedUniqueIdentifiers,
  archiveUniqueIdentifier,
} from '../common/utils/archive-unique-identifier.util';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { QueryCustomersDto } from './dto/query-customers.dto';

export type CustomerAccessContext = {
  roles?: string[];
  operatorId?: string | null;
};

type SalesRepCustomerScope = {
  tripIds: string[];
  routeAreaIds: string[];
  customerIds: string[];
};

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateCustomerDto) {
    await archiveDeletedUniqueIdentifiers(this.prisma.customer, [
      { field: 'code', value: dto.code, maxLength: 50 },
    ]);
    const existing = await this.prisma.customer.findFirst({
      where: { code: dto.code, deletedAt: null },
    });

    if (existing) {
      throw new ConflictException('Customer code already exists.');
    }

    return this.prisma.customer.create({
      data: { ...dto },
      include: this.defaultInclude,
    });
  }

  async findAll(query: QueryCustomersDto, access?: CustomerAccessContext) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const salesRepScope = await this.resolveSalesRepCustomerScope(access);
    if (salesRepScope === null) {
      return toPaginatedResult([], 0, page, pageSize);
    }

    const baseWhere: Prisma.CustomerWhereInput = {
      ...(query.includeDeleted ? {} : { deletedAt: null }),
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.routeAreaId ? { routeAreaId: query.routeAreaId } : {}),
      ...(query.allowCredit === undefined ? {} : { allowCredit: query.allowCredit }),
    };
    const scopedWhere = salesRepScope ? this.buildSalesRepCustomerWhere(salesRepScope) : null;
    const searchWhere: Prisma.CustomerWhereInput | null = query.search
      ? {
          OR: [
            { code: { contains: query.search } },
            { name: { contains: query.search } },
            { mobile: { contains: query.search } },
            { phone: { contains: query.search } },
          ],
        }
      : null;
    const where = this.andWhere(baseWhere, scopedWhere, searchWhere);

    const [data, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: this.defaultInclude,
      }),
      this.prisma.customer.count({ where }),
    ]);

    const balances = await this.prisma.customerBalance.findMany({
      where: { customerId: { in: data.map((item) => item.id) } },
    });

    const balanceMap = new Map(
      balances.map((item) => [item.customerId, item.outstandingAmount]),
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

  async findOne(id: string, access?: CustomerAccessContext) {
    const salesRepScope = await this.resolveSalesRepCustomerScope(access);
    if (salesRepScope === null) {
      throw new NotFoundException('Customer not found.');
    }

    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: this.defaultInclude,
    });

    if (!customer || customer.deletedAt) {
      throw new NotFoundException('Customer not found.');
    }

    this.assertSalesRepCanReadCustomer(customer, salesRepScope);

    const scopedDocumentWhere = salesRepScope
      ? { distributionTripId: { in: salesRepScope.tripIds } }
      : {};
    const [balance, salesInvoices, receiptVouchers] = await this.prisma.$transaction([
      this.prisma.customerBalance.findUnique({
        where: { customerId: id },
      }),
      this.prisma.salesInvoice.findMany({
        where: { customerId: id, deletedAt: null, ...scopedDocumentWhere },
        orderBy: { documentDate: 'desc' },
        select: {
          id: true,
          documentNo: true,
          documentDate: true,
          status: true,
          paymentStatus: true,
          totalAmount: true,
          cashAmount: true,
          creditAmount: true,
          outstandingAmount: true,
        },
      }),
      this.prisma.receiptVoucher.findMany({
        where: { customerId: id, deletedAt: null, ...scopedDocumentWhere },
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
    const salesReturns = salesRepScope
      ? []
      : await this.prisma.salesReturnVoucher.findMany({
          where: { customerId: id, deletedAt: null },
          orderBy: { documentDate: 'desc' },
          select: {
            id: true,
            documentNo: true,
            documentDate: true,
            status: true,
            totalAmount: true,
            cashRefundAmount: true,
            creditAmount: true,
          },
        });

    return {
      ...customer,
      outstandingAmount: balance?.outstandingAmount ?? 0,
      relatedSections: [
        {
          title: 'فواتير المبيعات',
          rows: salesInvoices.map((invoice) => ({
            documentNo: invoice.documentNo,
            documentDate: invoice.documentDate,
            status: invoice.status,
            paymentStatus: invoice.paymentStatus,
            totalAmount: invoice.totalAmount,
            cashAmount: invoice.cashAmount,
            creditAmount: invoice.creditAmount,
            outstandingAmount: invoice.outstandingAmount,
            detailUrl: `/transactions/sales-invoices/${invoice.id}`,
          })),
        },
        {
          title: 'سندات القبض',
          rows: receiptVouchers.map((voucher) => ({
            documentNo: voucher.documentNo,
            documentDate: voucher.documentDate,
            status: voucher.status,
            totalAmount: voucher.totalAmount,
            allocatedAmount: voucher.allocatedAmount,
            unallocatedAmount: voucher.unallocatedAmount,
            detailUrl: `/transactions/receipt-vouchers/${voucher.id}`,
          })),
        },
        {
          title: 'مرتجعات المبيعات',
          rows: salesReturns.map((voucher) => ({
            documentNo: voucher.documentNo,
            documentDate: voucher.documentDate,
            status: voucher.status,
            totalAmount: voucher.totalAmount,
            cashRefundAmount: voucher.cashRefundAmount,
            creditAmount: voucher.creditAmount,
            detailUrl: `/transactions/sales-return-vouchers/${voucher.id}`,
          })),
        },
      ],
    };
  }

  async update(id: string, dto: UpdateCustomerDto) {
    await this.findOne(id);

    return this.prisma.customer.update({
      where: { id },
      data: dto,
      include: this.defaultInclude,
    });
  }

  async remove(id: string) {
    const customer = await this.findOne(id);

    return this.prisma.customer.update({
      where: { id },
      data: { code: archiveUniqueIdentifier(customer.code, 50), deletedAt: new Date() },
    });
  }

  private readonly defaultInclude = {
    routeArea: true,
  } satisfies Prisma.CustomerInclude;

  private async resolveSalesRepCustomerScope(
    access?: CustomerAccessContext,
  ): Promise<SalesRepCustomerScope | null | undefined> {
    const operatorId = this.resolveSalesRepOperatorId(access);
    if (operatorId === undefined) {
      return undefined;
    }
    if (operatorId === null) {
      return null;
    }

    const trips = await this.prisma.distributionTrip.findMany({
      where: {
        salesRepId: operatorId,
        deletedAt: null,
      },
      select: {
        id: true,
        routeAreaId: true,
      },
    });
    const tripIds = uniqueValues(trips.map((trip) => trip.id));
    if (tripIds.length === 0) {
      return null;
    }

    const routeAreaIds = uniqueValues(
      trips.map((trip) => trip.routeAreaId).filter((id): id is string => Boolean(id)),
    );
    const [invoiceCustomers, receiptCustomers] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where: {
          deletedAt: null,
          distributionTripId: { in: tripIds },
        },
        select: { customerId: true },
      }),
      this.prisma.receiptVoucher.findMany({
        where: {
          deletedAt: null,
          distributionTripId: { in: tripIds },
        },
        select: { customerId: true },
      }),
    ]);
    const customerIds = uniqueValues([
      ...invoiceCustomers.map((invoice) => invoice.customerId),
      ...receiptCustomers.map((receipt) => receipt.customerId),
    ]);

    if (routeAreaIds.length === 0 && customerIds.length === 0) {
      return null;
    }

    return {
      tripIds,
      routeAreaIds,
      customerIds,
    };
  }

  private buildSalesRepCustomerWhere(scope: SalesRepCustomerScope): Prisma.CustomerWhereInput | null {
    const allowed: Prisma.CustomerWhereInput[] = [
      ...(scope.routeAreaIds.length > 0 ? [{ routeAreaId: { in: scope.routeAreaIds } }] : []),
      ...(scope.customerIds.length > 0 ? [{ id: { in: scope.customerIds } }] : []),
    ];

    return allowed.length > 0 ? { OR: allowed } : null;
  }

  private assertSalesRepCanReadCustomer(
    customer: { id: string; routeAreaId?: string | null },
    scope?: SalesRepCustomerScope,
  ) {
    if (!scope) {
      return;
    }

    const isRouteAreaCustomer = Boolean(
      customer.routeAreaId && scope.routeAreaIds.includes(customer.routeAreaId),
    );
    const isPriorTripDocumentCustomer = scope.customerIds.includes(customer.id);
    if (!isRouteAreaCustomer && !isPriorTripDocumentCustomer) {
      throw new NotFoundException('Customer not found.');
    }
  }

  private andWhere(...items: Array<Prisma.CustomerWhereInput | null | undefined>) {
    const clauses = items.filter(
      (item): item is Prisma.CustomerWhereInput => Boolean(item && Object.keys(item).length > 0),
    );

    if (clauses.length === 0) {
      return {};
    }

    if (clauses.length === 1) {
      return clauses[0];
    }

    return { AND: clauses };
  }

  private resolveSalesRepOperatorId(access?: CustomerAccessContext) {
    const roles = access?.roles?.map((role) => role.trim().toUpperCase()) ?? [];
    if (!roles.includes('SALES_REP')) {
      return undefined;
    }

    return access?.operatorId?.trim() || null;
  }
}

function uniqueValues(values: string[]) {
  return Array.from(new Set(values.filter((value) => value.trim().length > 0)));
}
