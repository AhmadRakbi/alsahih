import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  DocumentStatus,
  PaymentStatus,
  Prisma,
  SalePaymentMode,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import { toDate, toOptionalDate } from '../common/utils/date.util';
import { PostingService } from '../posting/posting.service';
import {
  CreateSalesInvoiceDto,
  QuerySalesInvoicesDto,
  UpdateSalesInvoiceDto,
} from './sales-invoices.dto';

type SalesPriceHintItem = {
  documentNo: string;
  postingDate: Date;
  unitPrice: string;
  partyId: string;
  partyName: string | null;
  partyCode: string | null;
};

export type SalesInvoiceAccessContext = {
  roles?: string[];
  operatorId?: string | null;
};

type SalesRepCustomerScope = {
  routeAreaIds: string[];
  customerIds: string[];
};

@Injectable()
export class SalesInvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly postingService: PostingService,
  ) {}

  async create(dto: CreateSalesInvoiceDto, access?: SalesInvoiceAccessContext) {
    const createdInvoice = await this.prisma.$transaction(async (tx) => {
      await this.assertSalesRepCanCreateDraftInvoice(tx, dto, access);
      const source = await this.resolveSalesSource(tx, dto);
      const documentDate = toDate(dto.documentDate);
      const postingDate = dto.postingDate ? toDate(dto.postingDate) : documentDate;
      const documentNo = dto.documentNo?.trim() || (await this.buildNextSalesInvoiceDocumentNo(tx));

      const invoice = await tx.salesInvoice.create({
        data: {
          documentNo,
          documentDate,
          postingDate,
          status: DocumentStatus.DRAFT,
          distributionTripId: source.distributionTripId,
          vehicleId: source.vehicleId,
          storageLocationId: source.storageLocationId,
          cashHolderId: source.cashHolderId,
          customerId: dto.customerId,
          dueDate: toOptionalDate(dto.dueDate),
          paymentStatus:
            Number(dto.creditAmount ?? 0) === 0 ? PaymentStatus.PAID : PaymentStatus.UNPAID,
          paymentMode: dto.paymentMode,
          subtotalAmount: dto.subtotalAmount,
          discountAmount: dto.discountAmount ?? '0',
          taxAmount: dto.taxAmount ?? '0',
          totalAmount: dto.totalAmount,
          cashAmount: dto.cashAmount ?? '0',
          creditAmount: dto.creditAmount ?? '0',
          settledAmount: dto.cashAmount ?? '0',
          outstandingAmount: dto.creditAmount ?? '0',
          notes: dto.notes,
          createdBy: dto.createdBy,
        },
      });

      await tx.salesInvoiceLine.createMany({
        data: dto.lines.map((line, index) => ({
          salesInvoiceId: invoice.id,
          lineNo: index + 1,
          productId: line.productId,
          unitId: line.unitId,
          qty: line.qty,
          unitPrice: line.unitPrice,
          discountAmount: line.discountAmount ?? '0',
          lineTotal: (
            Number(line.qty) * Number(line.unitPrice) -
            Number(line.discountAmount ?? 0)
          ).toString(),
          createdBy: dto.createdBy,
        })),
      });

      return this.findOneWithLines(tx, invoice.id, access);
    });

    return createdInvoice;
  }

  async findAll(query: QuerySalesInvoicesDto, access?: SalesInvoiceAccessContext) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const scopedTripIds = await this.resolveSalesRepTripIds(access);
    if (scopedTripIds && scopedTripIds.length === 0) {
      return toPaginatedResult([], 0, page, pageSize);
    }

    const scopedDistributionTripIds = this.resolveScopedDistributionTripIds(
      scopedTripIds,
      query.distributionTripId,
    );
    if (scopedDistributionTripIds && scopedDistributionTripIds.length === 0) {
      return toPaginatedResult([], 0, page, pageSize);
    }

    const where: Prisma.SalesInvoiceWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.paymentStatus ? { paymentStatus: query.paymentStatus } : {}),
      ...(scopedDistributionTripIds
        ? { distributionTripId: { in: scopedDistributionTripIds } }
        : query.distributionTripId
          ? { distributionTripId: query.distributionTripId }
          : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.search
        ? {
            OR: [
              { documentNo: { contains: query.search } },
              { notes: { contains: query.search } },
            ],
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.salesInvoice.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.salesInvoice.count({ where }),
    ]);

    const customerIds = Array.from(
      new Set(data.map((item) => item.customerId).filter((id): id is string => Boolean(id))),
    );
    const vehicleIds = Array.from(
      new Set(data.map((item) => item.vehicleId).filter((id): id is string => Boolean(id))),
    );
    const distributionTripIds = Array.from(
      new Set(data.map((item) => item.distributionTripId).filter((id): id is string => Boolean(id))),
    );
    const storageLocationIds = Array.from(
      new Set(data.map((item) => item.storageLocationId).filter((id): id is string => Boolean(id))),
    );
    const cashHolderIds = Array.from(
      new Set(data.map((item) => item.cashHolderId).filter((id): id is string => Boolean(id))),
    );

    const [customers, vehicles, trips, locations, cashHolders] = await Promise.all([
      customerIds.length
        ? this.prisma.customer.findMany({
            where: { id: { in: customerIds } },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve([]),
      vehicleIds.length
        ? this.prisma.vehicle.findMany({
            where: { id: { in: vehicleIds } },
            select: { id: true, name: true, code: true, plateNo: true },
          })
        : Promise.resolve([]),
      distributionTripIds.length
        ? this.prisma.distributionTrip.findMany({
            where: { id: { in: distributionTripIds } },
            select: { id: true, documentNo: true },
          })
        : Promise.resolve([]),
      storageLocationIds.length
        ? this.prisma.storageLocation.findMany({
            where: { id: { in: storageLocationIds } },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve([]),
      cashHolderIds.length
        ? this.prisma.cashHolder.findMany({
            where: { id: { in: cashHolderIds } },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve([]),
    ]);

    const customerMap = new Map(
      customers.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );
    const vehicleMap = new Map(
      vehicles.map((item) => [item.id, [item.name, item.code, item.plateNo].filter(Boolean).join(' - ')]),
    );
    const tripMap = new Map(trips.map((item) => [item.id, item.documentNo]));
    const locationMap = new Map(
      locations.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );
    const cashHolderMap = new Map(
      cashHolders.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );

    const enrichedData = data.map((item) => ({
      ...item,
      customerName: customerMap.get(item.customerId) ?? null,
      vehicleName: item.vehicleId ? vehicleMap.get(item.vehicleId) ?? null : null,
      distributionTripNo: item.distributionTripId ? tripMap.get(item.distributionTripId) ?? null : null,
      storageLocationName: item.storageLocationId ? locationMap.get(item.storageLocationId) ?? null : null,
      cashHolderName: item.cashHolderId ? cashHolderMap.get(item.cashHolderId) ?? null : null,
    }));

    return toPaginatedResult(enrichedData, total, page, pageSize);
  }

  async findOne(id: string, access?: SalesInvoiceAccessContext) {
    return this.findOneWithLines(this.prisma, id, access);
  }

  async getPriceHint(customerId: string, productId: string) {
    const [sameCustomerHintBase, overallHintBase] = await Promise.all([
      this.findLatestSalesPriceHint(productId, customerId),
      this.findLatestSalesPriceHint(productId),
    ]);

    const customerIds = Array.from(
      new Set(
        [sameCustomerHintBase?.partyId, overallHintBase?.partyId].filter(
          (id): id is string => Boolean(id),
        ),
      ),
    );

    const customers = customerIds.length
      ? await this.prisma.customer.findMany({
          where: { id: { in: customerIds } },
          select: { id: true, name: true, code: true },
        })
      : [];

    const customerMap = new Map(customers.map((item) => [item.id, item]));

    const enrich = (item: SalesPriceHintItem | null): SalesPriceHintItem | null => {
      if (!item) return null;
      const customer = customerMap.get(item.partyId);
      return {
        ...item,
        partyName: customer?.name ?? null,
        partyCode: customer?.code ?? null,
      };
    };

    const sameParty = enrich(sameCustomerHintBase);
    const overall = enrich(overallHintBase);

    return {
      hint: sameParty,
      summary: {
        sameParty,
        overall,
      },
    };
  }

  private async findLatestSalesPriceHint(productId: string, customerId?: string) {
    const invoices = await this.prisma.salesInvoice.findMany({
      where: {
        status: DocumentStatus.APPROVED,
        deletedAt: null,
        ...(customerId ? { customerId } : {}),
      },
      orderBy: [{ postingDate: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        documentNo: true,
        postingDate: true,
        customerId: true,
      },
      take: 120,
    });

    if (invoices.length === 0) {
      return null;
    }

    const lines = await this.prisma.salesInvoiceLine.findMany({
      where: {
        productId,
        salesInvoiceId: { in: invoices.map((invoice) => invoice.id) },
      },
      select: {
        salesInvoiceId: true,
        unitPrice: true,
      },
    });

    if (lines.length === 0) {
      return null;
    }

    const lineByInvoiceId = new Map<string, (typeof lines)[number]>();
    for (const line of lines) {
      if (!lineByInvoiceId.has(line.salesInvoiceId)) {
        lineByInvoiceId.set(line.salesInvoiceId, line);
      }
    }

    const matchedInvoice = invoices.find((invoice) => lineByInvoiceId.has(invoice.id));
    if (!matchedInvoice) {
      return null;
    }

    const matchedLine = lineByInvoiceId.get(matchedInvoice.id);
    if (!matchedLine) {
      return null;
    }

    return {
      documentNo: matchedInvoice.documentNo,
      postingDate: matchedInvoice.postingDate,
      unitPrice: matchedLine.unitPrice.toString(),
      partyId: matchedInvoice.customerId,
      partyName: null,
      partyCode: null,
    } satisfies SalesPriceHintItem;
  }

  async update(id: string, dto: UpdateSalesInvoiceDto) {
    const invoice = await this.findOne(id);
    if (
      invoice.header.status === DocumentStatus.APPROVED ||
      invoice.header.status === DocumentStatus.CANCELLED
    ) {
      throw new BadRequestException('Approved/cancelled sales invoices cannot be updated.');
    }

    return this.prisma.$transaction(async (tx) => {
      const source = await this.resolveSalesSource(tx, {
        documentNo: dto.documentNo ?? invoice.header.documentNo,
        documentDate: dto.documentDate ?? toDate(invoice.header.documentDate).toISOString(),
        postingDate:
          dto.postingDate ??
          (dto.documentDate ? toDate(dto.documentDate).toISOString() : toDate(invoice.header.postingDate).toISOString()),
        distributionTripId: dto.distributionTripId ?? invoice.header.distributionTripId ?? undefined,
        vehicleId: dto.vehicleId ?? invoice.header.vehicleId ?? undefined,
        storageLocationId: dto.storageLocationId ?? invoice.header.storageLocationId ?? undefined,
        cashHolderId: dto.cashHolderId ?? invoice.header.cashHolderId ?? undefined,
        customerId: dto.customerId ?? invoice.header.customerId,
        dueDate: dto.dueDate ?? undefined,
        paymentMode: dto.paymentMode ?? invoice.header.paymentMode,
        subtotalAmount: dto.subtotalAmount ?? invoice.header.subtotalAmount.toString(),
        discountAmount: dto.discountAmount ?? invoice.header.discountAmount.toString(),
        taxAmount: dto.taxAmount ?? invoice.header.taxAmount.toString(),
        totalAmount: dto.totalAmount ?? invoice.header.totalAmount.toString(),
        cashAmount: dto.cashAmount ?? invoice.header.cashAmount.toString(),
        creditAmount: dto.creditAmount ?? invoice.header.creditAmount.toString(),
        notes: dto.notes ?? invoice.header.notes ?? undefined,
        createdBy: invoice.header.createdBy ?? undefined,
        lines:
          dto.lines?.map((line) => ({
            productId: line.productId,
            unitId: line.unitId,
            qty: line.qty,
            unitPrice: line.unitPrice,
            discountAmount: line.discountAmount,
          })) ??
          invoice.lines.map((line) => ({
            productId: line.productId,
            unitId: line.unitId,
            qty: line.qty.toString(),
            unitPrice: line.unitPrice.toString(),
            discountAmount: line.discountAmount.toString(),
          })),
      });

      await tx.salesInvoice.update({
        where: { id },
        data: {
          ...(dto.documentNo !== undefined ? { documentNo: dto.documentNo } : {}),
          ...(dto.customerId !== undefined ? { customerId: dto.customerId } : {}),
          ...(dto.paymentMode !== undefined ? { paymentMode: dto.paymentMode } : {}),
          ...(dto.subtotalAmount !== undefined ? { subtotalAmount: dto.subtotalAmount } : {}),
          ...(dto.discountAmount !== undefined ? { discountAmount: dto.discountAmount } : {}),
          ...(dto.taxAmount !== undefined ? { taxAmount: dto.taxAmount } : {}),
          ...(dto.totalAmount !== undefined ? { totalAmount: dto.totalAmount } : {}),
          ...(dto.cashAmount !== undefined ? { cashAmount: dto.cashAmount } : {}),
          ...(dto.creditAmount !== undefined ? { creditAmount: dto.creditAmount } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          distributionTripId: source.distributionTripId,
          vehicleId: source.vehicleId,
          storageLocationId: source.storageLocationId,
          cashHolderId: source.cashHolderId,
          ...(dto.documentDate ? { documentDate: toDate(dto.documentDate) } : {}),
          ...(dto.postingDate || dto.documentDate
            ? { postingDate: toDate(dto.postingDate ?? dto.documentDate!) }
            : {}),
          ...(dto.dueDate !== undefined ? { dueDate: toOptionalDate(dto.dueDate) } : {}),
          paymentStatus:
            dto.creditAmount !== undefined
              ? Number(dto.creditAmount) === 0
                ? PaymentStatus.PAID
                : PaymentStatus.UNPAID
              : undefined,
          settledAmount: dto.cashAmount,
          outstandingAmount: dto.creditAmount,
        },
      });

      if (dto.lines) {
        await tx.salesInvoiceLine.deleteMany({ where: { salesInvoiceId: id } });
        await tx.salesInvoiceLine.createMany({
          data: dto.lines.map((line, index) => ({
            salesInvoiceId: id,
            lineNo: index + 1,
            productId: line.productId,
            unitId: line.unitId,
            qty: line.qty,
            unitPrice: line.unitPrice,
            discountAmount: line.discountAmount ?? '0',
            lineTotal: (
              Number(line.qty) * Number(line.unitPrice) -
              Number(line.discountAmount ?? 0)
            ).toString(),
            createdBy: dto.updatedBy,
          })),
        });
      }

      return this.findOneWithLines(tx, id);
    });
  }

  async approve(id: string, approvedBy?: string) {
    const invoice = await this.findOne(id);
    return this.prisma.$transaction(async (tx) => {
      await tx.salesInvoice.update({
        where: { id },
        data: {
          status: DocumentStatus.APPROVED,
          approvedAt: new Date(),
          approvedBy,
        },
      });

      await this.postingService.postSalesInvoice(tx as never, invoice.header, invoice.lines);
      return this.findOneWithLines(tx, id);
    });
  }

  async cancel(id: string, cancelledBy?: string) {
    const invoice = await this.findOne(id);
    const hasReceipts = await this.prisma.receiptAllocation.count({
      where: { salesInvoiceId: id },
    });
    const hasReturns = await this.prisma.salesReturnVoucher.count({
      where: { sourceSalesInvoiceId: id, status: DocumentStatus.APPROVED },
    });

    if (hasReceipts > 0 || hasReturns > 0) {
      throw new BadRequestException('Cannot cancel sales invoice with receipts or returns.');
    }

    return this.prisma.$transaction(async (tx) => {
      if (invoice.header.status === DocumentStatus.APPROVED) {
        await this.postingService.postSalesInvoice(tx as never, invoice.header, invoice.lines, true);
        await this.postingService.markEntriesReversed(tx as never, 'SalesInvoice', id);
      }

      await tx.salesInvoice.update({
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

  private async findOneWithLines(
    client: PrismaService | Prisma.TransactionClient,
    id: string,
    access?: SalesInvoiceAccessContext,
  ) {
    const header = await client.salesInvoice.findUnique({ where: { id } });
    if (!header || header.deletedAt) {
      throw new NotFoundException('Sales invoice not found.');
    }
    await this.assertSalesRepCanReadTripDocument(client, header.distributionTripId, access);

    const lines = await client.salesInvoiceLine.findMany({
      where: { salesInvoiceId: id },
      orderBy: { lineNo: 'asc' },
    });
    const productIds = uniqueValues(lines.map((line) => line.productId));
    const unitIds = uniqueValues(lines.map((line) => line.unitId));
    const [customer, vehicle, trip, location, cashHolder, products, units] = await Promise.all([
      client.customer.findUnique({
        where: { id: header.customerId },
        select: { id: true, name: true, code: true },
      }),
      header.vehicleId
        ? client.vehicle.findUnique({
            where: { id: header.vehicleId },
            select: { id: true, name: true, code: true, plateNo: true },
          })
        : Promise.resolve(null),
      header.distributionTripId
        ? client.distributionTrip.findUnique({
            where: { id: header.distributionTripId },
            select: { id: true, documentNo: true },
          })
        : Promise.resolve(null),
      header.storageLocationId
        ? client.storageLocation.findUnique({
            where: { id: header.storageLocationId },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve(null),
      header.cashHolderId
        ? client.cashHolder.findUnique({
            where: { id: header.cashHolderId },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve(null),
      productIds.length > 0
        ? client.product.findMany({
            where: { id: { in: productIds } },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve([]),
      unitIds.length > 0
        ? client.unit.findMany({
            where: { id: { in: unitIds } },
            select: { id: true, name: true, code: true, symbol: true },
          })
        : Promise.resolve([]),
    ]);
    const productMap = new Map(products.map((item) => [item.id, item]));
    const unitMap = new Map(units.map((item) => [item.id, item]));
    const headerWithLabels = {
      ...header,
      customerName: buildLookupLabel([customer?.name, customer?.code]),
      vehicleName: buildLookupLabel([vehicle?.name, vehicle?.code, vehicle?.plateNo]),
      distributionTripNo: trip?.documentNo ?? null,
      storageLocationName: buildLookupLabel([location?.name, location?.code]),
      cashHolderName: buildLookupLabel([cashHolder?.name, cashHolder?.code]),
    };
    const linesWithLabels = lines.map((line) => {
      const product = productMap.get(line.productId);
      const unit = unitMap.get(line.unitId);

      return {
        ...line,
        productName: product?.name ?? null,
        productLabel: buildLookupLabel([product?.name, product?.code]),
        unitName: unit?.name ?? null,
        unitLabel: buildLookupLabel([unit?.name, unit?.code, unit?.symbol]),
      };
    });
    return {
      header: headerWithLabels,
      lines: linesWithLabels,
      relatedSections: [],
    };
  }

  private async resolveSalesRepTripIds(access?: SalesInvoiceAccessContext) {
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

  private async assertSalesRepCanCreateDraftInvoice(
    tx: Prisma.TransactionClient,
    dto: CreateSalesInvoiceDto,
    access?: SalesInvoiceAccessContext,
  ) {
    const operatorId = this.resolveSalesRepOperatorId(access);
    if (operatorId === undefined) {
      return;
    }
    if (operatorId === null) {
      throw new BadRequestException('Sales Rep operator link is required to create draft sales invoices.');
    }
    if (!dto.distributionTripId || !dto.vehicleId) {
      throw new BadRequestException('Sales Rep mobile invoices require an open distribution trip.');
    }

    const trip = await tx.distributionTrip.findFirst({
      where: {
        id: dto.distributionTripId,
        salesRepId: operatorId,
        deletedAt: null,
      },
      select: { id: true },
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

    await this.assertSalesRepDraftLineInputs(tx, dto.lines);
    this.assertSalesRepDraftHeaderAmounts(dto);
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

  private async assertSalesRepDraftLineInputs(
    tx: Prisma.TransactionClient,
    lines: CreateSalesInvoiceDto['lines'],
  ) {
    if (!Array.isArray(lines) || lines.length === 0) {
      throw new BadRequestException('At least one sales invoice line is required.');
    }

    const productIds = uniqueValues(lines.map((line) => line.productId));
    const products = await tx.product.findMany({
      where: {
        id: { in: productIds },
        deletedAt: null,
        isActive: true,
      },
      select: {
        id: true,
        baseUnitId: true,
      },
    });
    const productMap = new Map(products.map((product) => [product.id, product]));

    for (const [index, line] of lines.entries()) {
      const product = productMap.get(line.productId);
      if (!product) {
        throw new BadRequestException(`Selected product is not available in line ${index + 1}.`);
      }
      if (product.baseUnitId !== line.unitId) {
        throw new BadRequestException(`Sales Rep mobile lines must use the default unit in line ${index + 1}.`);
      }

      const qty = Number(line.qty);
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new BadRequestException(`Line ${index + 1} quantity must be greater than zero.`);
      }

      const unitPrice = Number(line.unitPrice);
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new BadRequestException(`Line ${index + 1} unit price must be zero or greater.`);
      }

      const discountAmount = Number(line.discountAmount ?? 0);
      if (!Number.isFinite(discountAmount) || discountAmount !== 0) {
        throw new BadRequestException(`Sales Rep mobile lines do not support discounts in line ${index + 1}.`);
      }
    }
  }

  private assertSalesRepDraftHeaderAmounts(dto: CreateSalesInvoiceDto) {
    const subtotal = this.roundCurrency(
      dto.lines.reduce((sum, line) => sum + Number(line.qty) * Number(line.unitPrice), 0),
    );
    const headerSubtotal = this.roundCurrency(Number(dto.subtotalAmount));
    const totalAmount = this.roundCurrency(Number(dto.totalAmount));
    const discountAmount = this.roundCurrency(Number(dto.discountAmount ?? 0));
    const taxAmount = this.roundCurrency(Number(dto.taxAmount ?? 0));
    const cashAmount = this.roundCurrency(Number(dto.cashAmount ?? 0));
    const creditAmount = this.roundCurrency(Number(dto.creditAmount ?? 0));

    const numericValues = [headerSubtotal, totalAmount, discountAmount, taxAmount, cashAmount, creditAmount];
    if (numericValues.some((value) => !Number.isFinite(value))) {
      throw new BadRequestException('Sales Rep mobile invoice amounts must be numeric.');
    }
    if (discountAmount !== 0 || taxAmount !== 0) {
      throw new BadRequestException('Sales Rep mobile invoices do not support discount or tax amounts.');
    }
    if (headerSubtotal !== subtotal || totalAmount !== subtotal) {
      throw new BadRequestException('Sales Rep mobile invoice totals must match the draft line totals.');
    }

    if (dto.paymentMode === SalePaymentMode.CASH) {
      if (cashAmount !== totalAmount || creditAmount !== 0) {
        throw new BadRequestException('Cash sales invoices must be fully cash with zero credit.');
      }
      return;
    }

    if (dto.paymentMode === SalePaymentMode.CREDIT) {
      if (cashAmount !== 0 || creditAmount !== totalAmount) {
        throw new BadRequestException('Credit sales invoices must be fully credit with zero cash.');
      }
      return;
    }

    if (
      dto.paymentMode === SalePaymentMode.MIXED &&
      (cashAmount <= 0 || creditAmount <= 0 || this.roundCurrency(cashAmount + creditAmount) !== totalAmount)
    ) {
      throw new BadRequestException('Mixed sales invoices must split the total between positive cash and credit amounts.');
    }
  }

  private roundCurrency(value: number) {
    if (!Number.isFinite(value)) {
      return Number.NaN;
    }

    return Math.round(value * 100) / 100;
  }

  private resolveScopedDistributionTripIds(scopedTripIds: string[] | undefined, requestedTripId?: string) {
    if (!scopedTripIds) {
      return undefined;
    }

    if (requestedTripId) {
      return scopedTripIds.includes(requestedTripId) ? [requestedTripId] : [];
    }

    return scopedTripIds;
  }

  private async assertSalesRepCanReadTripDocument(
    client: PrismaService | Prisma.TransactionClient,
    distributionTripId: string | null,
    access?: SalesInvoiceAccessContext,
  ) {
    const operatorId = this.resolveSalesRepOperatorId(access);
    if (operatorId === undefined) {
      return;
    }
    if (operatorId === null || !distributionTripId) {
      throw new NotFoundException('Sales invoice not found.');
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
      throw new NotFoundException('Sales invoice not found.');
    }
  }

  private resolveSalesRepOperatorId(access?: SalesInvoiceAccessContext) {
    const roles = access?.roles?.map((role) => role.trim().toUpperCase()) ?? [];
    if (!roles.includes('SALES_REP')) {
      return undefined;
    }

    return access?.operatorId?.trim() || null;
  }

  private async buildNextSalesInvoiceDocumentNo(tx: Prisma.TransactionClient) {
    const settings = await tx.appSetting.findUnique({
      where: { singletonKey: 'default' },
      select: { salesInvoicePrefix: true, invoiceNumberPadding: true },
    });
    const prefix = settings?.salesInvoicePrefix?.trim().replace(/\s+/g, '') || 'SI-';
    const padding = normalizeInvoiceNumberPadding(settings?.invoiceNumberPadding, 3);
    const values = await tx.salesInvoice.findMany({
      select: { documentNo: true },
    });

    return buildNextDocumentNo(values.map((item) => item.documentNo), prefix, padding);
  }

  private async resolveSalesSource(tx: Prisma.TransactionClient, dto: CreateSalesInvoiceDto) {
    const hasWarehouseSource = Boolean(dto.storageLocationId);

    if (hasWarehouseSource) {
      const location = await tx.storageLocation.findUnique({
        where: { id: dto.storageLocationId! },
      });
      if (!location) {
        throw new BadRequestException('موقع التخزين المحدد غير موجود.');
      }

      const requiresCashHolder = Number(dto.cashAmount ?? 0) > 0;
      if (requiresCashHolder && !dto.cashHolderId) {
        throw new BadRequestException('يرجى اختيار الحافظة النقدية عند البيع النقدي من المستودع.');
      }

      return {
        distributionTripId: null as string | null,
        vehicleId: null as string | null,
        storageLocationId: dto.storageLocationId!,
        cashHolderId: dto.cashHolderId ?? null,
      };
    }

    if (!dto.distributionTripId || !dto.vehicleId) {
      throw new BadRequestException('يرجى اختيار الرحلة والسيارة أو تحديد مستودع البيع.');
    }

    const trip = await tx.distributionTrip.findUnique({ where: { id: dto.distributionTripId } });
    if (!trip || !['OPEN', 'IN_PROGRESS'].includes(trip.status)) {
      throw new BadRequestException('فاتورة المبيعات عبر السيارة تتطلب رحلة مفتوحة.');
    }

    if (trip.vehicleId !== dto.vehicleId) {
      throw new BadRequestException('السيارة المختارة لا تطابق سيارة الرحلة.');
    }

    return {
      distributionTripId: dto.distributionTripId,
      vehicleId: dto.vehicleId,
      storageLocationId: null as string | null,
      cashHolderId: null as string | null,
    };
  }
}

function uniqueValues(values: Array<string | null | undefined>) {
  return Array.from(
    new Set(values.filter((value): value is string => typeof value === 'string' && value.trim().length > 0)),
  );
}

function buildLookupLabel(parts: Array<string | null | undefined>) {
  const values = parts.filter((part): part is string => typeof part === 'string' && part.trim().length > 0);
  return values.length > 0 ? values.join(' - ') : null;
}

function buildNextDocumentNo(existingValues: string[], prefix: string, padding: number) {
  const maxNumber = existingValues.reduce((max, value) => {
    const parsed = parseDocumentSequence(value);
    if (!parsed || parsed.prefix !== prefix) {
      return max;
    }

    return Math.max(max, parsed.number);
  }, 0);

  return `${prefix}${String(maxNumber + 1).padStart(padding, '0')}`;
}

function parseDocumentSequence(value: string) {
  const match = value.trim().match(/^(.*?)(\d+)$/);
  if (!match) {
    return null;
  }

  return {
    prefix: match[1],
    number: Number(match[2]),
  };
}

function normalizeInvoiceNumberPadding(value: number | undefined, fallback: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return Math.min(8, Math.max(2, fallback));
  }

  return Math.min(8, Math.max(2, Math.round(parsed)));
}
