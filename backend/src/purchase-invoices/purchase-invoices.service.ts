import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AllocationStatus, DocumentStatus, PaymentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import { toDate, toOptionalDate } from '../common/utils/date.util';
import { PostingService } from '../posting/posting.service';
import {
  CreatePurchaseInvoiceDto,
  QueryPurchaseInvoicesDto,
  UpdatePurchaseInvoiceDto,
} from './purchase-invoices.dto';

type PurchasePriceHintItem = {
  documentNo: string;
  postingDate: Date;
  unitPrice: string;
  partyId: string;
  partyName: string | null;
  partyCode: string | null;
};

@Injectable()
export class PurchaseInvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly postingService: PostingService,
  ) {}

  async create(dto: CreatePurchaseInvoiceDto) {
    return this.prisma.$transaction(async (tx) => {
      const documentDate = toDate(dto.documentDate);
      const postingDate = dto.postingDate ? toDate(dto.postingDate) : documentDate;
      const documentNo = dto.documentNo?.trim() || (await this.buildNextPurchaseInvoiceDocumentNo(tx));
      const invoice = await tx.purchaseInvoice.create({
        data: {
          documentNo,
          documentDate,
          postingDate,
          status: DocumentStatus.DRAFT,
          supplierId: dto.supplierId,
          storageLocationId: dto.storageLocationId,
          supplierInvoiceNo: dto.supplierInvoiceNo,
          dueDate: toOptionalDate(dto.dueDate),
          paymentStatus: PaymentStatus.UNPAID,
          subtotalAmount: dto.subtotalAmount,
          discountAmount: dto.discountAmount ?? '0',
          taxAmount: dto.taxAmount ?? '0',
          totalAmount: dto.totalAmount,
          settledAmount: '0',
          outstandingAmount: dto.totalAmount,
          notes: dto.notes,
          createdBy: dto.createdBy,
        },
      });

      await tx.purchaseInvoiceLine.createMany({
        data: dto.lines.map((line, index) => ({
          purchaseInvoiceId: invoice.id,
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

      await this.syncLinkedPaymentVoucher(tx, invoice.id, dto, dto.createdBy);

      return this.findOneWithLines(tx, invoice.id);
    });
  }

  async findAll(query: QueryPurchaseInvoicesDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.PurchaseInvoiceWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.paymentStatus ? { paymentStatus: query.paymentStatus } : {}),
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.search
        ? {
            OR: [
              { documentNo: { contains: query.search } },
              { supplierInvoiceNo: { contains: query.search } },
            ],
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.purchaseInvoice.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.purchaseInvoice.count({ where }),
    ]);

    const supplierIds = Array.from(
      new Set(data.map((item) => item.supplierId).filter((id): id is string => Boolean(id))),
    );
    const locationIds = Array.from(
      new Set(data.map((item) => item.storageLocationId).filter((id): id is string => Boolean(id))),
    );

    const [suppliers, locations] = await Promise.all([
      supplierIds.length
        ? this.prisma.supplier.findMany({
            where: { id: { in: supplierIds } },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve([]),
      locationIds.length
        ? this.prisma.storageLocation.findMany({
            where: { id: { in: locationIds } },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve([]),
    ]);

    const supplierMap = new Map(
      suppliers.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );
    const locationMap = new Map(
      locations.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );

    const enrichedData = data.map((item) => ({
      ...item,
      supplierName: supplierMap.get(item.supplierId) ?? null,
      storageLocationName: locationMap.get(item.storageLocationId) ?? null,
    }));

    return toPaginatedResult(enrichedData, total, page, pageSize);
  }

  async findOne(id: string) {
    return this.findOneWithLines(this.prisma, id);
  }

  async getPriceHint(supplierId: string, productId: string) {
    const [sameSupplierHintBase, overallHintBase] = await Promise.all([
      this.findLatestPurchasePriceHint(productId, supplierId),
      this.findLatestPurchasePriceHint(productId),
    ]);

    const supplierIds = Array.from(
      new Set(
        [sameSupplierHintBase?.partyId, overallHintBase?.partyId].filter(
          (id): id is string => Boolean(id),
        ),
      ),
    );

    const suppliers = supplierIds.length
      ? await this.prisma.supplier.findMany({
          where: { id: { in: supplierIds } },
          select: { id: true, name: true, code: true },
        })
      : [];

    const supplierMap = new Map(suppliers.map((item) => [item.id, item]));

    const enrich = (item: PurchasePriceHintItem | null): PurchasePriceHintItem | null => {
      if (!item) return null;
      const supplier = supplierMap.get(item.partyId);
      return {
        ...item,
        partyName: supplier?.name ?? null,
        partyCode: supplier?.code ?? null,
      };
    };

    const sameParty = enrich(sameSupplierHintBase);
    const overall = enrich(overallHintBase);

    return {
      hint: sameParty,
      summary: {
        sameParty,
        overall,
      },
    };
  }

  private async findLatestPurchasePriceHint(productId: string, supplierId?: string) {
    const invoices = await this.prisma.purchaseInvoice.findMany({
      where: {
        status: DocumentStatus.APPROVED,
        deletedAt: null,
        ...(supplierId ? { supplierId } : {}),
      },
      orderBy: [{ postingDate: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        documentNo: true,
        postingDate: true,
        supplierId: true,
      },
      take: 120,
    });

    if (invoices.length === 0) {
      return null;
    }

    const lines = await this.prisma.purchaseInvoiceLine.findMany({
      where: {
        productId,
        purchaseInvoiceId: { in: invoices.map((invoice) => invoice.id) },
      },
      select: {
        purchaseInvoiceId: true,
        unitPrice: true,
      },
    });

    if (lines.length === 0) {
      return null;
    }

    const lineByInvoiceId = new Map<string, (typeof lines)[number]>();
    for (const line of lines) {
      if (!lineByInvoiceId.has(line.purchaseInvoiceId)) {
        lineByInvoiceId.set(line.purchaseInvoiceId, line);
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
      partyId: matchedInvoice.supplierId,
      partyName: null,
      partyCode: null,
    } satisfies PurchasePriceHintItem;
  }

  async update(id: string, dto: UpdatePurchaseInvoiceDto) {
    const invoice = await this.findOne(id);
    if (
      invoice.header.status === DocumentStatus.APPROVED ||
      invoice.header.status === DocumentStatus.CANCELLED
    ) {
      throw new BadRequestException('Approved/cancelled purchase invoices cannot be updated.');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.purchaseInvoice.update({
        where: { id },
        data: {
          documentNo: dto.documentNo,
          documentDate: dto.documentDate ? toDate(dto.documentDate) : undefined,
          postingDate: dto.postingDate || dto.documentDate ? toDate(dto.postingDate ?? dto.documentDate!) : undefined,
          supplierId: dto.supplierId,
          storageLocationId: dto.storageLocationId,
          supplierInvoiceNo: dto.supplierInvoiceNo,
          dueDate: toOptionalDate(dto.dueDate),
          subtotalAmount: dto.subtotalAmount,
          discountAmount: dto.discountAmount,
          taxAmount: dto.taxAmount,
          totalAmount: dto.totalAmount,
          outstandingAmount: dto.totalAmount,
          notes: dto.notes,
          updatedBy: dto.updatedBy,
        },
      });

      if (dto.lines) {
        await tx.purchaseInvoiceLine.deleteMany({ where: { purchaseInvoiceId: id } });
        await tx.purchaseInvoiceLine.createMany({
          data: dto.lines.map((line, index) => ({
            purchaseInvoiceId: id,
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

      await this.syncLinkedPaymentVoucher(tx, id, dto, dto.updatedBy);

      return this.findOneWithLines(tx, id);
    });
  }

  async approve(id: string, approvedBy?: string) {
    const invoice = await this.findOne(id);
    if (invoice.header.status === DocumentStatus.APPROVED) {
      throw new BadRequestException('Purchase invoice already approved.');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.purchaseInvoice.update({
        where: { id },
        data: {
          status: DocumentStatus.APPROVED,
          approvedAt: new Date(),
          approvedBy,
        },
      });

      await this.postingService.postPurchaseInvoice(tx as never, invoice.header, invoice.lines);

      const linkedVoucher = await this.findLinkedPaymentVoucher(tx, id);
      if (linkedVoucher && linkedVoucher.status !== DocumentStatus.CANCELLED) {
        if (linkedVoucher.status !== DocumentStatus.APPROVED) {
          await tx.supplierPaymentVoucher.update({
            where: { id: linkedVoucher.id },
            data: {
              status: DocumentStatus.APPROVED,
              approvedAt: new Date(),
              approvedBy,
            },
          });

          await this.postingService.postSupplierPayment(tx as never, {
            ...linkedVoucher,
            status: DocumentStatus.APPROVED,
          });
        }

        await this.postingService.recomputePurchaseInvoicePayment(tx as never, id);
      }

      return this.findOneWithLines(tx, id);
    });
  }

  async cancel(id: string, cancelledBy?: string) {
    const invoice = await this.findOne(id);
    const linkedVoucher = await this.findLinkedPaymentVoucher(this.prisma, id);
    const allocations = await this.prisma.supplierPaymentAllocation.count({
      where: {
        purchaseInvoiceId: id,
        ...(linkedVoucher ? { supplierPaymentVoucherId: { not: linkedVoucher.id } } : {}),
      },
    });

    if (allocations > 0) {
      throw new BadRequestException('Cannot cancel purchase invoice with payment allocations.');
    }

    return this.prisma.$transaction(async (tx) => {
      const currentLinkedVoucher = await this.findLinkedPaymentVoucher(tx, id);

      if (currentLinkedVoucher) {
        if (currentLinkedVoucher.status === DocumentStatus.APPROVED) {
          await this.postingService.postSupplierPayment(tx as never, currentLinkedVoucher, true);
          await this.postingService.markEntriesReversed(
            tx as never,
            'SupplierPaymentVoucher',
            currentLinkedVoucher.id,
          );
        }

        await tx.supplierPaymentVoucher.update({
          where: { id: currentLinkedVoucher.id },
          data: {
            status: DocumentStatus.CANCELLED,
            cancelledAt: new Date(),
            cancelledBy,
          },
        });
      }

      if (invoice.header.status === DocumentStatus.APPROVED) {
        await this.postingService.postPurchaseInvoice(tx as never, invoice.header, invoice.lines, true);
        await this.postingService.markEntriesReversed(tx as never, 'PurchaseInvoice', id);
      }

      await tx.purchaseInvoice.update({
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
    const header = await client.purchaseInvoice.findUnique({ where: { id } });
    if (!header || header.deletedAt) {
      throw new NotFoundException('Purchase invoice not found.');
    }

    const lines = await client.purchaseInvoiceLine.findMany({
      where: { purchaseInvoiceId: id },
      orderBy: { lineNo: 'asc' },
    });
    const linkedVoucher = await this.findLinkedPaymentVoucher(client, id);
    const productIds = uniqueValues(lines.map((line) => line.productId));
    const unitIds = uniqueValues(lines.map((line) => line.unitId));

    const [supplier, location, cashHolder, paymentMethod, products, units] = await Promise.all([
      client.supplier.findUnique({
        where: { id: header.supplierId },
        select: { id: true, name: true, code: true },
      }),
      client.storageLocation.findUnique({
        where: { id: header.storageLocationId },
        select: { id: true, name: true, code: true },
      }),
      linkedVoucher?.cashHolderId
        ? client.cashHolder.findUnique({
            where: { id: linkedVoucher.cashHolderId },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve(null),
      linkedVoucher?.paymentMethodId
        ? client.paymentMethod.findUnique({
            where: { id: linkedVoucher.paymentMethodId },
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
    const settledAmount = Number(header.settledAmount);
    const totalAmount = Number(header.totalAmount);
    const paymentEntryMode =
      settledAmount <= 0 ? 'UNPAID' : settledAmount >= totalAmount ? 'PAID' : 'PARTIAL';

    const headerWithLabels = {
      ...header,
      supplierName: buildLookupLabel([supplier?.name, supplier?.code]),
      storageLocationName: buildLookupLabel([location?.name, location?.code]),
      cashHolderId: linkedVoucher?.cashHolderId ?? null,
      paymentMethodId: linkedVoucher?.paymentMethodId ?? null,
      cashHolderName: buildLookupLabel([cashHolder?.name, cashHolder?.code]),
      paymentMethodName: buildLookupLabel([paymentMethod?.name, paymentMethod?.code]),
      paymentEntryMode,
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

    return { header: headerWithLabels, lines: linesWithLabels };
  }

  private async syncLinkedPaymentVoucher(
    tx: Prisma.TransactionClient,
    purchaseInvoiceId: string,
    dto: CreatePurchaseInvoiceDto | UpdatePurchaseInvoiceDto,
    actorId?: string,
  ) {
    const currentInvoice = await tx.purchaseInvoice.findUnique({
      where: { id: purchaseInvoiceId },
      select: {
        documentNo: true,
        documentDate: true,
        postingDate: true,
        supplierId: true,
      },
    });

    if (!currentInvoice) {
      throw new NotFoundException('Purchase invoice not found.');
    }

    const paymentMode = dto.paymentEntryMode ?? 'UNPAID';
    const totalAmount = Number(dto.totalAmount ?? 0);
    const paidAmount =
      paymentMode === 'PAID'
        ? totalAmount
        : paymentMode === 'PARTIAL'
          ? Number(dto.paidAmount ?? 0)
          : 0;

    const linkedVoucher = await this.findLinkedPaymentVoucher(tx, purchaseInvoiceId);

    if (paymentMode === 'UNPAID' || paidAmount <= 0) {
      if (linkedVoucher && linkedVoucher.status !== DocumentStatus.APPROVED) {
        await tx.supplierPaymentAllocation.deleteMany({
          where: { supplierPaymentVoucherId: linkedVoucher.id },
        });
        await tx.supplierPaymentVoucher.delete({
          where: { id: linkedVoucher.id },
        });
      }
      return;
    }

    if (!dto.cashHolderId || !dto.paymentMethodId) {
      throw new BadRequestException('اختر الحافظة النقدية وطريقة الدفع عند تحديد دفعة للفاتورة.');
    }

    const voucherData = {
      documentNo: `${dto.documentNo ?? currentInvoice.documentNo}-PAY`,
      documentDate: dto.documentDate ? toDate(dto.documentDate) : currentInvoice.documentDate,
      postingDate: dto.postingDate
        ? toDate(dto.postingDate)
        : dto.documentDate
          ? toDate(dto.documentDate)
          : currentInvoice.postingDate,
      supplierId: dto.supplierId ?? currentInvoice.supplierId,
      cashHolderId: dto.cashHolderId,
      paymentMethodId: dto.paymentMethodId,
      referenceNo: this.buildAutoPaymentReference(purchaseInvoiceId),
      totalAmount: paidAmount.toString(),
      allocatedAmount: paidAmount.toString(),
      unallocatedAmount: '0',
      notes: 'تم إنشاؤه تلقائيًا من فاتورة الشراء.',
    };

    let voucherId = linkedVoucher?.id;
    if (linkedVoucher) {
      await tx.supplierPaymentVoucher.update({
        where: { id: linkedVoucher.id },
        data: {
          ...voucherData,
          updatedBy: actorId,
        },
      });

      await tx.supplierPaymentAllocation.deleteMany({
        where: { supplierPaymentVoucherId: linkedVoucher.id },
      });
    } else {
      const createdVoucher = await tx.supplierPaymentVoucher.create({
        data: {
          ...voucherData,
          status: DocumentStatus.DRAFT,
          createdBy: actorId,
        },
      });
      voucherId = createdVoucher.id;
    }

    if (!voucherId) {
      throw new BadRequestException('تعذر تجهيز سند الدفع التلقائي للفاتورة.');
    }

    await tx.supplierPaymentAllocation.create({
      data: {
        supplierPaymentVoucherId: voucherId,
        purchaseInvoiceId,
        allocatedAmount: paidAmount.toString(),
        allocationStatus: AllocationStatus.ALLOCATED,
        createdBy: actorId,
      },
    });
  }

  private async findLinkedPaymentVoucher(
    client: PrismaService | Prisma.TransactionClient,
    purchaseInvoiceId: string,
  ) {
    return client.supplierPaymentVoucher.findFirst({
      where: {
        referenceNo: this.buildAutoPaymentReference(purchaseInvoiceId),
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  private buildAutoPaymentReference(purchaseInvoiceId: string) {
    return `AUTO-PI:${purchaseInvoiceId}`;
  }

  private async buildNextPurchaseInvoiceDocumentNo(tx: Prisma.TransactionClient) {
    const settings = await tx.appSetting.findUnique({
      where: { singletonKey: 'default' },
      select: { purchaseInvoicePrefix: true, invoiceNumberPadding: true },
    });
    const prefix = settings?.purchaseInvoicePrefix?.trim().replace(/\s+/g, '') || 'PI-';
    const padding = normalizeInvoiceNumberPadding(settings?.invoiceNumberPadding, 3);
    const values = await tx.purchaseInvoice.findMany({
      select: { documentNo: true },
    });

    return buildNextDocumentNo(values.map((item) => item.documentNo), prefix, padding);
  }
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

function uniqueValues(values: Array<string | null | undefined>) {
  return Array.from(
    new Set(values.filter((value): value is string => typeof value === 'string' && value.trim().length > 0)),
  );
}

function buildLookupLabel(parts: Array<string | null | undefined>) {
  const values = parts.filter((part): part is string => typeof part === 'string' && part.trim().length > 0);
  return values.length > 0 ? values.join(' - ') : null;
}
