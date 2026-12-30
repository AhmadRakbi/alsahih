import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ApprovalActionType, DocumentStatus, Prisma } from '@prisma/client';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import { toDate } from '../common/utils/date.util';
import { PostingService } from '../posting/posting.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateOpeningBalanceDocumentDto,
  QueryOpeningBalanceDocumentsDto,
  UpdateOpeningBalanceDocumentDto,
} from './opening-balance-documents.dto';

@Injectable()
export class OpeningBalanceDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly postingService: PostingService,
  ) {}

  async create(dto: CreateOpeningBalanceDocumentDto) {
    this.validateOpeningBalanceLines(dto.lines);

    return this.prisma.$transaction(async (tx) => {
      const header = await tx.openingBalanceDocument.create({
        data: {
          documentNo: dto.documentNo,
          documentDate: toDate(dto.documentDate),
          postingDate: toDate(dto.postingDate),
          effectiveDate: toDate(dto.effectiveDate),
          status: DocumentStatus.DRAFT,
          notes: dto.notes,
          createdBy: dto.createdBy,
        },
      });

      await tx.openingBalanceLine.createMany({
        data: dto.lines.map((line, index) => ({
          openingBalanceDocumentId: header.id,
          lineNo: index + 1,
          ...line,
          createdBy: dto.createdBy,
        })),
      });

      const document = await this.findOneWithLines(tx, header.id);
      if (dto.autoApprove) {
        return this.approveWithinTransaction(tx, document, dto.createdBy);
      }

      return document;
    });
  }

  async findAll(query: QueryOpeningBalanceDocumentsDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.OpeningBalanceDocumentWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? { documentNo: { contains: query.search } }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.openingBalanceDocument.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.openingBalanceDocument.count({ where }),
    ]);

    return toPaginatedResult(data, total, page, pageSize);
  }

  async findOne(id: string) {
    return this.findOneWithLines(this.prisma, id);
  }

  async update(id: string, dto: UpdateOpeningBalanceDocumentDto) {
    const current = await this.findOne(id);
    if (
      current.header.status === DocumentStatus.APPROVED ||
      current.header.status === DocumentStatus.CANCELLED
    ) {
      throw new BadRequestException('Approved/cancelled opening balances cannot be updated.');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.openingBalanceDocument.update({
        where: { id },
        data: {
          documentNo: dto.documentNo,
          documentDate: dto.documentDate ? toDate(dto.documentDate) : undefined,
          postingDate: dto.postingDate ? toDate(dto.postingDate) : undefined,
          effectiveDate: dto.effectiveDate ? toDate(dto.effectiveDate) : undefined,
          notes: dto.notes,
          updatedBy: dto.updatedBy,
        },
      });

      if (dto.lines) {
        this.validateOpeningBalanceLines(dto.lines);
        await tx.openingBalanceLine.deleteMany({ where: { openingBalanceDocumentId: id } });
        await tx.openingBalanceLine.createMany({
          data: dto.lines.map((line, index) => ({
            openingBalanceDocumentId: id,
            lineNo: index + 1,
            ...line,
            createdBy: dto.updatedBy,
          })),
        });
      }

      return this.findOneWithLines(tx, id);
    });
  }

  async approve(id: string, approvedBy?: string) {
    const document = await this.findOne(id);
    if (document.header.status === DocumentStatus.APPROVED) {
      throw new BadRequestException('Opening balance already approved.');
    }

    return this.prisma.$transaction((tx) => this.approveWithinTransaction(tx, document, approvedBy));
  }

  async cancel(id: string, cancelledBy?: string) {
    const document = await this.findOne(id);

    return this.prisma.$transaction(async (tx) => {
      if (document.header.status === DocumentStatus.APPROVED) {
        await this.postingService.postOpeningBalance(tx as never, document.header, document.lines, true);
        await this.postingService.markEntriesReversed(tx as never, 'OpeningBalanceDocument', id);
      }

      await tx.openingBalanceDocument.update({
        where: { id },
        data: {
          status: DocumentStatus.CANCELLED,
          cancelledAt: new Date(),
          cancelledBy,
          isLocked: false,
        },
      });

      await tx.approvalAction.create({
        data: {
          documentType: 'OpeningBalanceDocument',
          documentId: id,
          actionType: ApprovalActionType.CANCEL,
          fromStatus: document.header.status,
          toStatus: DocumentStatus.CANCELLED,
          actionBy: cancelledBy,
          remarks: 'Cancelled opening balance document.',
        },
      });

      return this.findOneWithLines(tx, id);
    });
  }

  private async approveWithinTransaction(
    tx: Prisma.TransactionClient,
    document: Awaited<ReturnType<OpeningBalanceDocumentsService['findOne']>>,
    approvedBy?: string,
  ) {
    const documentId = document.header.id;

    await tx.openingBalanceDocument.update({
      where: { id: documentId },
      data: {
        status: DocumentStatus.APPROVED,
        approvedAt: new Date(),
        approvedBy,
        isLocked: true,
      },
    });

    await this.postingService.postOpeningBalance(tx as never, document.header, document.lines);
    await tx.approvalAction.create({
      data: {
        documentType: 'OpeningBalanceDocument',
        documentId,
        actionType: ApprovalActionType.APPROVE,
        fromStatus: document.header.status,
        toStatus: DocumentStatus.APPROVED,
        actionBy: approvedBy,
        remarks: 'Approved opening balance document.',
      },
    });

    return this.findOneWithLines(tx, documentId);
  }

  private async findOneWithLines(client: PrismaService | Prisma.TransactionClient, id: string) {
    const header = await client.openingBalanceDocument.findUnique({ where: { id } });
    if (!header || header.deletedAt) {
      throw new NotFoundException('Opening balance document not found.');
    }

    const lines = await client.openingBalanceLine.findMany({
      where: { openingBalanceDocumentId: id },
      orderBy: { lineNo: 'asc' },
    });

    const [approvalActions, attachments] = await Promise.all([
      client.approvalAction.findMany({
        where: {
          documentType: 'OpeningBalanceDocument',
          documentId: id,
        },
        orderBy: { actionAt: 'desc' },
        take: 20,
      }),
      client.documentAttachment.findMany({
        where: {
          documentType: 'OpeningBalanceDocument',
          documentId: id,
          deletedAt: null,
        },
        orderBy: { uploadedAt: 'desc' },
        take: 20,
      }),
    ]);

    const relatedSections: Array<{ title: string; rows: Array<Record<string, unknown>> }> = [];
    if (approvalActions.length > 0) {
      relatedSections.push({
        title: 'سجل الاعتمادات',
        rows: approvalActions.map((action) => ({
          documentType: action.documentType,
          documentId: action.documentId,
          actionType: action.actionType,
          fromStatus: action.fromStatus,
          toStatus: action.toStatus,
          actionBy: action.actionBy,
          actionAt: action.actionAt,
          remarks: action.remarks,
          detailUrl: `/operations/approval-actions/${action.id}`,
        })),
      });
    }

    if (attachments.length > 0) {
      relatedSections.push({
        title: 'مرفقات المستندات',
        rows: attachments.map((attachment) => ({
          fileName: attachment.fileName,
          documentType: attachment.documentType,
          documentId: attachment.documentId,
          mimeType: attachment.mimeType,
          fileSizeBytes: attachment.fileSizeBytes,
          uploadedAt: attachment.uploadedAt,
          uploadedBy: attachment.uploadedBy,
          notes: attachment.notes,
          detailUrl: `/operations/document-attachments/${attachment.id}`,
        })),
      });
    }

    return { header, lines, relatedSections };
  }

  private validateOpeningBalanceLines(lines: CreateOpeningBalanceDocumentDto['lines']) {
    for (const line of lines) {
      switch (line.targetType) {
        case 'INVENTORY':
          if (!line.productId || !line.storageLocationId || !line.signedQty) {
            throw new BadRequestException('سطر رصيد المخزون يحتاج المادة والموقع والكمية.');
          }
          break;
        case 'CUSTOMER':
          if (!line.customerId || !line.signedAmount) {
            throw new BadRequestException('سطر رصيد العميل يحتاج العميل والمبلغ.');
          }
          break;
        case 'SUPPLIER':
          if (!line.supplierId || !line.signedAmount) {
            throw new BadRequestException('سطر رصيد المورد يحتاج المورد والمبلغ.');
          }
          break;
        case 'CASH':
          if (!line.cashHolderId || !line.signedAmount) {
            throw new BadRequestException('سطر الرصيد النقدي يحتاج الحافظة والمبلغ.');
          }
          break;
        case 'VEHICLE_CUSTODY':
          if (!line.vehicleId || !line.custodyDimension) {
            throw new BadRequestException('سطر عهدة السيارة يحتاج السيارة ونوع العهدة.');
          }

          if (line.custodyDimension === 'STOCK' && (!line.productId || !line.signedQty)) {
            throw new BadRequestException('سطر عهدة السيارة المخزنية يحتاج المادة والكمية.');
          }

          if (line.custodyDimension === 'CASH' && !line.signedAmount) {
            throw new BadRequestException('سطر عهدة السيارة النقدية يحتاج المبلغ.');
          }
          break;
      }
    }
  }
}
