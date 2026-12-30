import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AllocationStatus, CashHolderType, DocumentStatus, Prisma, TripStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import { toDate } from '../common/utils/date.util';
import { PostingService } from '../posting/posting.service';
import {
  CreateReceiptVoucherDto,
  QueryReceiptVouchersDto,
  UpdateReceiptVoucherDto,
} from './receipt-vouchers.dto';

export type ReceiptVoucherAccessContext = {
  roles?: string[];
  operatorId?: string | null;
};

type SalesRepCustomerScope = {
  routeAreaIds: string[];
  customerIds: string[];
};

@Injectable()
export class ReceiptVouchersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly postingService: PostingService,
  ) {}

  async create(dto: CreateReceiptVoucherDto, access?: ReceiptVoucherAccessContext) {
    return this.prisma.$transaction(async (tx) => {
      await this.assertSalesRepCanCreateDraftReceipt(tx, dto, access);

      const allocatedAmount = dto.allocations?.reduce((sum, item) => sum + Number(item.allocatedAmount), 0) ?? 0;
      if (allocatedAmount > Number(dto.totalAmount)) {
        throw new BadRequestException('Allocated amount cannot exceed total amount.');
      }

      const header = await tx.receiptVoucher.create({
        data: {
          documentNo: dto.documentNo,
          documentDate: toDate(dto.documentDate),
          postingDate: toDate(dto.postingDate),
          status: DocumentStatus.DRAFT,
          customerId: dto.customerId,
          distributionTripId: dto.distributionTripId,
          cashHolderId: dto.cashHolderId,
          paymentMethodId: dto.paymentMethodId,
          referenceNo: dto.referenceNo,
          totalAmount: dto.totalAmount,
          allocatedAmount: allocatedAmount.toString(),
          unallocatedAmount: (Number(dto.totalAmount) - allocatedAmount).toString(),
          notes: dto.notes,
          createdBy: dto.createdBy,
        },
      });

      if (dto.allocations?.length) {
        await tx.receiptAllocation.createMany({
          data: dto.allocations.map((item) => ({
            receiptVoucherId: header.id,
            salesInvoiceId: item.salesInvoiceId,
            allocatedAmount: item.allocatedAmount,
            allocationStatus: AllocationStatus.ALLOCATED,
            createdBy: dto.createdBy,
          })),
        });
      }

      return this.findOneWithAllocations(tx, header.id, access);
    });
  }

  async findAll(query: QueryReceiptVouchersDto, access?: ReceiptVoucherAccessContext) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const scopedTripIds = await this.resolveSalesRepTripIds(access);
    if (scopedTripIds && scopedTripIds.length === 0) {
      return toPaginatedResult([], 0, page, pageSize);
    }

    const where: Prisma.ReceiptVoucherWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(scopedTripIds ? { distributionTripId: { in: scopedTripIds } } : {}),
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
      this.prisma.receiptVoucher.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.receiptVoucher.count({ where }),
    ]);

    const customerIds = Array.from(
      new Set(data.map((item) => item.customerId).filter((id): id is string => Boolean(id))),
    );
    const cashHolderIds = Array.from(
      new Set(data.map((item) => item.cashHolderId).filter((id): id is string => Boolean(id))),
    );
    const paymentMethodIds = Array.from(
      new Set(data.map((item) => item.paymentMethodId).filter((id): id is string => Boolean(id))),
    );
    const distributionTripIds = Array.from(
      new Set(data.map((item) => item.distributionTripId).filter((id): id is string => Boolean(id))),
    );

    const [customers, cashHolders, paymentMethods, trips] = await Promise.all([
      customerIds.length
        ? this.prisma.customer.findMany({
            where: { id: { in: customerIds } },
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
      distributionTripIds.length
        ? this.prisma.distributionTrip.findMany({
            where: { id: { in: distributionTripIds } },
            select: { id: true, documentNo: true },
          })
        : Promise.resolve([]),
    ]);

    const customerMap = new Map(
      customers.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );
    const cashHolderMap = new Map(
      cashHolders.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );
    const paymentMethodMap = new Map(
      paymentMethods.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );
    const tripMap = new Map(trips.map((item) => [item.id, item.documentNo]));

    const enrichedData = data.map((item) => ({
      ...item,
      customerName: customerMap.get(item.customerId) ?? null,
      cashHolderName: cashHolderMap.get(item.cashHolderId) ?? null,
      paymentMethodName: paymentMethodMap.get(item.paymentMethodId) ?? null,
      distributionTripNo: item.distributionTripId ? tripMap.get(item.distributionTripId) ?? null : null,
    }));

    return toPaginatedResult(enrichedData, total, page, pageSize);
  }

  async findOne(id: string, access?: ReceiptVoucherAccessContext) {
    return this.findOneWithAllocations(this.prisma, id, access);
  }

  async update(id: string, dto: UpdateReceiptVoucherDto) {
    const voucher = await this.findOne(id);
    if (
      voucher.header.status === DocumentStatus.APPROVED ||
      voucher.header.status === DocumentStatus.CANCELLED
    ) {
      throw new BadRequestException('Approved/cancelled receipt vouchers cannot be updated.');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.receiptVoucher.update({
        where: { id },
        data: {
          documentNo: dto.documentNo,
          documentDate: dto.documentDate ? toDate(dto.documentDate) : undefined,
          postingDate: dto.postingDate ? toDate(dto.postingDate) : undefined,
          customerId: dto.customerId,
          distributionTripId: dto.distributionTripId,
          cashHolderId: dto.cashHolderId,
          paymentMethodId: dto.paymentMethodId,
          referenceNo: dto.referenceNo,
          totalAmount: dto.totalAmount,
          notes: dto.notes,
          updatedBy: dto.updatedBy,
        },
      });

      if (dto.allocations) {
        const allocatedAmount = dto.allocations.reduce(
          (sum, item) => sum + Number(item.allocatedAmount),
          0,
        );

        await tx.receiptAllocation.deleteMany({ where: { receiptVoucherId: id } });
        await tx.receiptAllocation.createMany({
          data: dto.allocations.map((item) => ({
            receiptVoucherId: id,
            salesInvoiceId: item.salesInvoiceId,
            allocatedAmount: item.allocatedAmount,
            allocationStatus: AllocationStatus.ALLOCATED,
            createdBy: dto.updatedBy,
          })),
        });

        await tx.receiptVoucher.update({
          where: { id },
          data: {
            allocatedAmount: allocatedAmount.toString(),
            unallocatedAmount: (
              Number(dto.totalAmount ?? voucher.header.totalAmount) - allocatedAmount
            ).toString(),
          },
        });
      }

      return this.findOneWithAllocations(tx, id);
    });
  }

  async approve(id: string, approvedBy?: string) {
    const voucher = await this.findOne(id);

    if (voucher.header.status === DocumentStatus.APPROVED) {
      throw new BadRequestException('Receipt voucher already approved.');
    }

    if (voucher.header.status === DocumentStatus.CANCELLED) {
      throw new BadRequestException('Cancelled receipt vouchers cannot be approved.');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.receiptVoucher.update({
        where: { id },
        data: {
          status: DocumentStatus.APPROVED,
          approvedAt: new Date(),
          approvedBy,
        },
      });

      await this.postingService.postReceipt(tx as never, voucher.header);
      for (const allocation of voucher.allocations) {
        await this.postingService.recomputeSalesInvoicePayment(tx as never, allocation.salesInvoiceId);
      }

      return this.findOneWithAllocations(tx, id);
    });
  }

  async cancel(id: string, cancelledBy?: string) {
    const voucher = await this.findOne(id);
    return this.prisma.$transaction(async (tx) => {
      if (voucher.header.status === DocumentStatus.APPROVED) {
        await this.postingService.postReceipt(tx as never, voucher.header, true);
        await this.postingService.markEntriesReversed(tx as never, 'ReceiptVoucher', id);
      }

      await tx.receiptVoucher.update({
        where: { id },
        data: {
          status: DocumentStatus.CANCELLED,
          cancelledAt: new Date(),
          cancelledBy,
        },
      });

      for (const allocation of voucher.allocations) {
        await this.postingService.recomputeSalesInvoicePayment(tx as never, allocation.salesInvoiceId);
      }

      return this.findOneWithAllocations(tx, id);
    });
  }

  private async findOneWithAllocations(
    client: PrismaService | Prisma.TransactionClient,
    id: string,
    access?: ReceiptVoucherAccessContext,
  ) {
    const header = await client.receiptVoucher.findUnique({ where: { id } });
    if (!header || header.deletedAt) {
      throw new NotFoundException('Receipt voucher not found.');
    }
    await this.assertSalesRepCanReadTripDocument(client, header.distributionTripId, access);

    const allocations = await client.receiptAllocation.findMany({
      where: { receiptVoucherId: id },
    });

    return { header, allocations };
  }

  private async resolveSalesRepTripIds(access?: ReceiptVoucherAccessContext) {
    const operatorId = this.resolveSalesRepOperatorId(access);
    if (operatorId === undefined) {
      return undefined;
    }
    if (operatorId === null) {
      return [];
    }

    const trips = await this.prisma.distributionTrip.findMany({
      where: {
        salesRepId: operatorId,
        deletedAt: null,
      },
      select: { id: true },
    });

    return trips.map((trip) => trip.id);
  }

  private async assertSalesRepCanCreateDraftReceipt(
    tx: Prisma.TransactionClient,
    dto: CreateReceiptVoucherDto,
    access?: ReceiptVoucherAccessContext,
  ) {
    const operatorId = this.resolveSalesRepOperatorId(access);
    if (operatorId === undefined) {
      return;
    }
    if (operatorId === null) {
      throw new BadRequestException('Sales Rep operator link is required to create draft receipt vouchers.');
    }
    if (!dto.distributionTripId) {
      throw new BadRequestException('Sales Rep mobile receipts require an open distribution trip.');
    }
    if (dto.allocations?.length) {
      throw new BadRequestException('Sales Rep mobile receipts do not support allocations.');
    }

    const amount = Number(dto.totalAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Receipt amount must be greater than zero.');
    }

    const trip = await tx.distributionTrip.findFirst({
      where: {
        id: dto.distributionTripId,
        salesRepId: operatorId,
        status: { in: [TripStatus.OPEN, TripStatus.IN_PROGRESS] },
        deletedAt: null,
      },
      select: {
        id: true,
        vehicleId: true,
        routeAreaId: true,
      },
    });
    if (!trip) {
      throw new BadRequestException('Selected distribution trip is not available for this Sales Rep.');
    }

    const customerScope = await this.resolveSalesRepCustomerScope(tx, operatorId);
    if (!customerScope) {
      throw new BadRequestException('No scoped customers are available for this Sales Rep.');
    }

    const customer = await tx.customer.findUnique({
      where: { id: dto.customerId },
      select: {
        id: true,
        routeAreaId: true,
        isActive: true,
        deletedAt: true,
      },
    });
    if (
      !customer ||
      !customer.isActive ||
      customer.deletedAt ||
      !this.isCustomerInSalesRepScope(customer, customerScope)
    ) {
      throw new BadRequestException('Selected customer is not available for this Sales Rep.');
    }

    const cashHolder = await tx.cashHolder.findUnique({
      where: { id: dto.cashHolderId },
      select: {
        id: true,
        holderType: true,
        responsibleOperatorId: true,
        isActive: true,
        deletedAt: true,
        vehicle: {
          select: { id: true },
        },
      },
    });
    const isTripVehicleCashHolder = cashHolder?.vehicle?.id === trip.vehicleId;
    const isResponsibleCashHolder = cashHolder?.responsibleOperatorId === operatorId;
    if (
      !cashHolder ||
      cashHolder.deletedAt ||
      !cashHolder.isActive ||
      cashHolder.holderType !== CashHolderType.VEHICLE ||
      (!isTripVehicleCashHolder && !isResponsibleCashHolder)
    ) {
      throw new BadRequestException('Selected cash holder is not available for this Sales Rep receipt.');
    }

    const paymentMethod = await tx.paymentMethod.findUnique({
      where: { id: dto.paymentMethodId },
      select: {
        id: true,
        isActive: true,
        deletedAt: true,
      },
    });
    if (!paymentMethod || paymentMethod.deletedAt || !paymentMethod.isActive) {
      throw new BadRequestException('Selected payment method is not active.');
    }
  }

  private async resolveSalesRepCustomerScope(
    tx: Prisma.TransactionClient,
    operatorId: string,
  ): Promise<SalesRepCustomerScope | null> {
    const trips = await tx.distributionTrip.findMany({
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
      tx.salesInvoice.findMany({
        where: {
          deletedAt: null,
          distributionTripId: { in: tripIds },
        },
        select: { customerId: true },
      }),
      tx.receiptVoucher.findMany({
        where: {
          deletedAt: null,
          distributionTripId: { in: tripIds },
        },
        select: { customerId: true },
      }),
    ]);
    const customerIds = uniqueValues([
      ...invoiceCustomers.map((invoice) => invoice.customerId),
      ...receiptCustomers.map((voucher) => voucher.customerId),
    ]);

    if (routeAreaIds.length === 0 && customerIds.length === 0) {
      return null;
    }

    return {
      routeAreaIds,
      customerIds,
    };
  }

  private isCustomerInSalesRepScope(
    customer: { id: string; routeAreaId?: string | null },
    scope: SalesRepCustomerScope,
  ) {
    const isRouteAreaCustomer = Boolean(
      customer.routeAreaId && scope.routeAreaIds.includes(customer.routeAreaId),
    );
    const isPriorTripDocumentCustomer = scope.customerIds.includes(customer.id);
    return isRouteAreaCustomer || isPriorTripDocumentCustomer;
  }

  private async assertSalesRepCanReadTripDocument(
    client: PrismaService | Prisma.TransactionClient,
    distributionTripId: string | null,
    access?: ReceiptVoucherAccessContext,
  ) {
    const operatorId = this.resolveSalesRepOperatorId(access);
    if (operatorId === undefined) {
      return;
    }
    if (operatorId === null || !distributionTripId) {
      throw new NotFoundException('Receipt voucher not found.');
    }

    const trip = await client.distributionTrip.findFirst({
      where: {
        id: distributionTripId,
        salesRepId: operatorId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!trip) {
      throw new NotFoundException('Receipt voucher not found.');
    }
  }

  private resolveSalesRepOperatorId(access?: ReceiptVoucherAccessContext) {
    const roles = access?.roles?.map((role) => role.trim().toUpperCase()) ?? [];
    if (!roles.includes('SALES_REP')) {
      return undefined;
    }

    return access?.operatorId?.trim() || null;
  }
}

function uniqueValues(values: Array<string | null | undefined>) {
  return Array.from(
    new Set(values.filter((value): value is string => typeof value === 'string' && value.trim().length > 0)),
  );
}
