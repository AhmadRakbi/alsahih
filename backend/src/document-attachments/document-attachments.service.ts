import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import { constants } from 'fs';
import { access, mkdir, readFile, stat, unlink, writeFile } from 'fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'path';
import { resolveConfiguredRuntimePath } from '../common/utils/runtime-paths.util';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateDocumentAttachmentDto,
  QueryDocumentAttachmentsDto,
  UpdateDocumentAttachmentDto,
  UploadDocumentAttachmentDto,
} from './document-attachments.dto';

type UploadedAttachmentInput = {
  buffer: Buffer;
  originalname?: string;
  mimetype?: string;
};

export type DocumentAttachmentAccessContext = {
  sub?: string;
  roles?: string[];
  operatorId?: string | null;
};

const DEFAULT_ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
];

@Injectable()
export class DocumentAttachmentsService {
  private lastRetentionRunAt = 0;

  constructor(private readonly prisma: PrismaService) {}

  async create(
    dto: CreateDocumentAttachmentDto,
    actorOrAccess?: string | DocumentAttachmentAccessContext,
  ) {
    await this.maybeRunRetentionPolicy();

    const documentType = this.normalizeDocumentType(dto.documentType);
    const access = this.resolveAccessContext(actorOrAccess);
    await this.assertSalesRepCanAccessDocumentTarget(access, documentType, dto.documentId);

    const fileName = this.normalizeFileName(dto.fileName);
    const storageKey = this.normalizeStorageKey(dto.storageKey?.trim() || dto.filePath?.trim() || '');
    const resolvedPath = this.resolveAttachmentPath(storageKey);

    await this.assertReadableFile(resolvedPath);
    const fileStats = await stat(resolvedPath);
    const fileBuffer = await readFile(resolvedPath);
    const contentSha256 = createHash('sha256').update(fileBuffer).digest('hex');

    const retentionUntil = this.resolveRetentionDeadline({
      retentionUntil: dto.retentionUntil,
      retentionDays: undefined,
    });

    const record = await this.prisma.documentAttachment.create({
      data: {
        documentType,
        documentId: dto.documentId,
        fileName,
        filePath: storageKey,
        storageKey,
        contentSha256,
        mimeType: dto.mimeType?.trim() || null,
        fileSizeBytes: dto.fileSizeBytes ?? Number(fileStats.size),
        uploadedBy: this.resolveActorId(actorOrAccess) ?? dto.uploadedBy ?? null,
        notes: dto.notes?.trim() || null,
        retentionUntil,
      },
    });

    return {
      ...record,
      storageRoot: this.getAttachmentsStorageRoot(),
    };
  }

  async upload(
    file: UploadedAttachmentInput,
    dto: UploadDocumentAttachmentDto,
    actorOrAccess?: string | DocumentAttachmentAccessContext,
  ) {
    await this.maybeRunRetentionPolicy();
    await this.ensureAttachmentsStorageRoot();

    const documentType = this.normalizeDocumentType(dto.documentType);
    const access = this.resolveAccessContext(actorOrAccess);
    await this.assertSalesRepCanAccessDocumentTarget(access, documentType, dto.documentId);

    const originalName = this.normalizeFileName(file.originalname || 'attachment.bin');
    const normalizedMimeType = this.normalizeMimeType(file.mimetype);
    const extension = this.normalizeExtension(extname(originalName));
    const maxFileBytes = this.getAttachmentMaxFileBytes();

    if (!file.buffer?.length) {
      throw new BadRequestException('Attachment file is empty.');
    }

    if (file.buffer.length > maxFileBytes) {
      throw new BadRequestException(
        `Attachment file exceeds max size (${Math.floor(maxFileBytes / (1024 * 1024))} MB).`,
      );
    }

    this.assertAllowedMimeType(normalizedMimeType);
    this.assertAllowedExtension(extension);

    const now = new Date();
    const shard = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const generatedFileName = `${randomUUID()}${extension}`;
    const storageKey = join(documentType, shard, generatedFileName).replace(/\\/g, '/');
    const resolvedPath = this.resolveAttachmentPath(storageKey);

    await mkdir(dirname(resolvedPath), { recursive: true });
    await writeFile(resolvedPath, file.buffer, { mode: 0o600 });

    const contentSha256 = createHash('sha256').update(file.buffer).digest('hex');
    const retentionUntil = this.resolveRetentionDeadline({
      retentionDays: dto.retentionDays,
    });

    const record = await this.prisma.documentAttachment.create({
      data: {
        documentType,
        documentId: dto.documentId,
        fileName: originalName,
        filePath: storageKey,
        storageKey,
        contentSha256,
        mimeType: normalizedMimeType,
        fileSizeBytes: file.buffer.length,
        uploadedBy: this.resolveActorId(actorOrAccess) ?? null,
        notes: dto.notes?.trim() || null,
        retentionUntil,
      },
    });

    return {
      ...record,
      maxFileBytes,
    };
  }

  async findAll(query: QueryDocumentAttachmentsDto, access?: DocumentAttachmentAccessContext) {
    await this.maybeRunRetentionPolicy();

    const { page, pageSize, skip, take } = buildPagination(query);
    const documentType = query.documentType ? this.normalizeDocumentType(query.documentType) : undefined;
    const salesRepWhere = await this.resolveSalesRepAttachmentWhere(access, documentType, query.documentId);
    if (salesRepWhere === null) {
      return toPaginatedResult([], 0, page, pageSize);
    }

    const queryWhere: Prisma.DocumentAttachmentWhereInput = salesRepWhere ?? {
      ...(documentType ? { documentType } : {}),
      ...(query.documentId ? { documentId: query.documentId } : {}),
    };
    const searchWhere: Prisma.DocumentAttachmentWhereInput | null = query.search
      ? {
          OR: [
            { fileName: { contains: query.search } },
            { documentType: { contains: query.search } },
            { notes: { contains: query.search } },
          ],
        }
      : null;
    const where: Prisma.DocumentAttachmentWhereInput = {
      deletedAt: null,
      ...(searchWhere ? { AND: [queryWhere, searchWhere] } : queryWhere),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.documentAttachment.findMany({
        where,
        skip,
        take,
        orderBy: { uploadedAt: 'desc' },
      }),
      this.prisma.documentAttachment.count({ where }),
    ]);

    return toPaginatedResult(data, total, page, pageSize);
  }

  async findOne(id: string, access?: DocumentAttachmentAccessContext) {
    const record = await this.prisma.documentAttachment.findFirst({
      where: {
        id,
        deletedAt: null,
      },
    });
    if (!record) {
      throw new NotFoundException('Document attachment not found.');
    }
    await this.assertSalesRepCanAccessDocumentTarget(access, record.documentType, record.documentId);
    return record;
  }

  async resolveDownload(id: string, accessContext?: DocumentAttachmentAccessContext) {
    await this.maybeRunRetentionPolicy();

    const record = await this.findOne(id, accessContext);
    const resolvedPath = this.resolveAttachmentPath(record.storageKey || record.filePath);

    try {
      await access(resolvedPath, constants.R_OK);
    } catch {
      await this.prisma.documentAttachment.update({
        where: { id: record.id },
        data: {
          deletedAt: new Date(),
          notes: this.appendRetentionNote(record.notes, '[retention] file missing on disk'),
        },
      });
      throw new NotFoundException('Attachment file is not available.');
    }

    return {
      filePath: resolvedPath,
      fileName: this.normalizeFileName(record.fileName),
      mimeType: record.mimeType?.trim() || null,
      fileSizeBytes: record.fileSizeBytes ?? null,
      contentSha256: record.contentSha256 ?? null,
    };
  }

  async update(
    id: string,
    dto: UpdateDocumentAttachmentDto,
    access?: DocumentAttachmentAccessContext,
  ) {
    const current = await this.findOne(id, access);

    const updatePayload: Prisma.DocumentAttachmentUpdateInput = {
      ...(dto.fileName ? { fileName: this.normalizeFileName(dto.fileName) } : {}),
      ...(dto.mimeType !== undefined ? { mimeType: dto.mimeType?.trim() || null } : {}),
      ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
      ...(dto.retentionUntil !== undefined
        ? { retentionUntil: dto.retentionUntil ? this.parseIsoDate(dto.retentionUntil) : null }
        : {}),
    };

    if (Object.keys(updatePayload).length === 0) {
      return current;
    }

    return this.prisma.documentAttachment.update({
      where: { id },
      data: updatePayload,
    });
  }

  async remove(id: string, actorId?: string) {
    const record = await this.findOne(id);
    const resolvedPath = this.resolveAttachmentPath(record.storageKey || record.filePath);

    let removedFromDisk = false;
    try {
      await unlink(resolvedPath);
      removedFromDisk = true;
    } catch {
      removedFromDisk = false;
    }

    const deletedAt = new Date();
    await this.prisma.documentAttachment.update({
      where: { id },
      data: {
        deletedAt,
        notes: this.appendRetentionNote(
          record.notes,
          `[delete] removed by ${actorId ?? 'system'} at ${deletedAt.toISOString()}`,
        ),
      },
    });

    return {
      ok: true,
      id,
      deletedAt: deletedAt.toISOString(),
      removedFromDisk,
    };
  }

  async runRetentionPolicy(batchSizeInput?: number, actorId?: string) {
    const batchSize = Math.max(1, Math.min(5000, Number(batchSizeInput ?? 250)));
    const now = new Date();
    const defaultCutoff = this.computeDefaultRetentionCutoff(now);

    const where: Prisma.DocumentAttachmentWhereInput = {
      deletedAt: null,
      OR: [
        { retentionUntil: { lte: now } },
        ...(defaultCutoff ? [{ retentionUntil: null, uploadedAt: { lte: defaultCutoff } }] : []),
      ],
    };

    const candidates = await this.prisma.documentAttachment.findMany({
      where,
      orderBy: { uploadedAt: 'asc' },
      take: batchSize,
    });

    let removedFiles = 0;
    let alreadyMissing = 0;

    for (const attachment of candidates) {
      const resolvedPath = this.resolveAttachmentPath(attachment.storageKey || attachment.filePath);
      try {
        await unlink(resolvedPath);
        removedFiles += 1;
      } catch {
        alreadyMissing += 1;
      }

      await this.prisma.documentAttachment.update({
        where: { id: attachment.id },
        data: {
          deletedAt: now,
          notes: this.appendRetentionNote(
            attachment.notes,
            `[retention] purged by ${actorId ?? 'system'} at ${now.toISOString()}`,
          ),
        },
      });
    }

    this.lastRetentionRunAt = Date.now();

    return {
      ok: true,
      scanned: candidates.length,
      markedDeleted: candidates.length,
      removedFiles,
      alreadyMissing,
      retentionDaysDefault: this.getDefaultRetentionDays(),
      runAt: now.toISOString(),
    };
  }

  private async resolveSalesRepAttachmentWhere(
    access: DocumentAttachmentAccessContext | undefined,
    documentType?: string,
    documentId?: string,
  ): Promise<Prisma.DocumentAttachmentWhereInput | null | undefined> {
    const operatorId = this.resolveSalesRepOperatorId(access);
    if (operatorId === undefined) {
      return undefined;
    }
    if (operatorId === null) {
      return null;
    }

    if (documentType && !this.isSalesRepAttachmentDocumentType(documentType)) {
      return null;
    }

    if (documentType && documentId) {
      const canAccess = await this.canSalesRepAccessDocumentTarget(operatorId, documentType, documentId);
      return canAccess ? { documentType, documentId } : null;
    }

    if (documentType) {
      const documentIds = await this.resolveSalesRepDocumentIdsForType(operatorId, documentType);
      return documentIds.length > 0
        ? { documentType, documentId: { in: documentIds } }
        : null;
    }

    const targetFilters: Prisma.DocumentAttachmentWhereInput[] = [];
    for (const targetType of ['distribution-trips', 'sales-invoices', 'receipt-vouchers']) {
      const documentIds = await this.resolveSalesRepDocumentIdsForType(operatorId, targetType);
      if (documentId) {
        if (documentIds.includes(documentId)) {
          targetFilters.push({ documentType: targetType, documentId });
        }
        continue;
      }

      if (documentIds.length > 0) {
        targetFilters.push({ documentType: targetType, documentId: { in: documentIds } });
      }
    }

    return targetFilters.length > 0 ? { OR: targetFilters } : null;
  }

  private async assertSalesRepCanAccessDocumentTarget(
    access: DocumentAttachmentAccessContext | undefined,
    documentTypeInput: string,
    documentId: string,
  ) {
    const operatorId = this.resolveSalesRepOperatorId(access);
    if (operatorId === undefined) {
      return;
    }

    const documentType = this.normalizeDocumentType(documentTypeInput);
    if (
      operatorId === null ||
      !this.isSalesRepAttachmentDocumentType(documentType) ||
      !(await this.canSalesRepAccessDocumentTarget(operatorId, documentType, documentId))
    ) {
      throw new NotFoundException('Document attachment target not found.');
    }
  }

  private async canSalesRepAccessDocumentTarget(
    operatorId: string,
    documentType: string,
    documentId: string,
  ) {
    if (documentType === 'distribution-trips') {
      return this.canSalesRepAccessTrip(operatorId, documentId);
    }

    if (documentType === 'sales-invoices') {
      const invoice = await this.prisma.salesInvoice.findFirst({
        where: {
          id: documentId,
          deletedAt: null,
        },
        select: { distributionTripId: true },
      });

      return Boolean(
        invoice?.distributionTripId &&
          (await this.canSalesRepAccessTrip(operatorId, invoice.distributionTripId)),
      );
    }

    if (documentType === 'receipt-vouchers') {
      const receipt = await this.prisma.receiptVoucher.findFirst({
        where: {
          id: documentId,
          deletedAt: null,
        },
        select: { distributionTripId: true },
      });

      return Boolean(
        receipt?.distributionTripId &&
          (await this.canSalesRepAccessTrip(operatorId, receipt.distributionTripId)),
      );
    }

    return false;
  }

  private async resolveSalesRepDocumentIdsForType(operatorId: string, documentType: string) {
    const tripIds = await this.resolveSalesRepTripIds(operatorId);
    if (tripIds.length === 0) {
      return [];
    }

    if (documentType === 'distribution-trips') {
      return tripIds;
    }

    if (documentType === 'sales-invoices') {
      const invoices = await this.prisma.salesInvoice.findMany({
        where: {
          deletedAt: null,
          distributionTripId: { in: tripIds },
        },
        select: { id: true },
      });
      return invoices.map((item) => item.id);
    }

    if (documentType === 'receipt-vouchers') {
      const receipts = await this.prisma.receiptVoucher.findMany({
        where: {
          deletedAt: null,
          distributionTripId: { in: tripIds },
        },
        select: { id: true },
      });
      return receipts.map((item) => item.id);
    }

    return [];
  }

  private async canSalesRepAccessTrip(operatorId: string, tripId: string) {
    const trip = await this.prisma.distributionTrip.findFirst({
      where: {
        id: tripId,
        salesRepId: operatorId,
        deletedAt: null,
      },
      select: { id: true },
    });

    return Boolean(trip);
  }

  private async resolveSalesRepTripIds(operatorId: string) {
    const trips = await this.prisma.distributionTrip.findMany({
      where: {
        salesRepId: operatorId,
        deletedAt: null,
      },
      select: { id: true },
    });

    return trips.map((trip) => trip.id);
  }

  private resolveAccessContext(actorOrAccess?: string | DocumentAttachmentAccessContext) {
    return typeof actorOrAccess === 'object' && actorOrAccess !== null ? actorOrAccess : undefined;
  }

  private resolveActorId(actorOrAccess?: string | DocumentAttachmentAccessContext) {
    if (typeof actorOrAccess === 'string') {
      return actorOrAccess;
    }

    return actorOrAccess?.sub;
  }

  private resolveSalesRepOperatorId(access?: DocumentAttachmentAccessContext) {
    const roles = access?.roles?.map((role) => role.trim().toUpperCase()) ?? [];
    if (!roles.includes('SALES_REP')) {
      return undefined;
    }

    return access?.operatorId?.trim() || null;
  }

  private isSalesRepAttachmentDocumentType(documentType: string) {
    return ['distribution-trips', 'sales-invoices', 'receipt-vouchers'].includes(documentType);
  }

  private async maybeRunRetentionPolicy() {
    const now = Date.now();
    if (now - this.lastRetentionRunAt < 60_000) {
      return;
    }

    try {
      await this.runRetentionPolicy(50);
    } catch {
      // Keep business flow available even if retention cleanup fails.
    }
  }

  private getAttachmentsStorageRoot() {
    const configured = process.env.ATTACHMENTS_STORAGE_DIR?.trim();
    return resolveConfiguredRuntimePath(configured, 'private_uploads', 'document_attachments');
  }

  private async ensureAttachmentsStorageRoot() {
    await mkdir(this.getAttachmentsStorageRoot(), { recursive: true });
  }

  private getAttachmentMaxFileBytes() {
    const maxMb = Number(process.env.ATTACHMENTS_MAX_FILE_SIZE_MB ?? 20);
    if (!Number.isFinite(maxMb) || maxMb <= 0) {
      return 20 * 1024 * 1024;
    }

    return Math.floor(maxMb * 1024 * 1024);
  }

  private getDefaultRetentionDays() {
    const retentionDays = Number(process.env.ATTACHMENTS_RETENTION_DAYS ?? 365);
    if (!Number.isFinite(retentionDays) || retentionDays < 0) {
      return 365;
    }

    return Math.floor(retentionDays);
  }

  private computeDefaultRetentionCutoff(now: Date) {
    const retentionDays = this.getDefaultRetentionDays();
    if (retentionDays <= 0) {
      return null;
    }

    return new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000);
  }

  private resolveRetentionDeadline(input: { retentionUntil?: string; retentionDays?: number }) {
    if (input.retentionUntil) {
      return this.parseIsoDate(input.retentionUntil);
    }

    if (input.retentionDays !== undefined) {
      const days = Number(input.retentionDays);
      if (!Number.isFinite(days) || days <= 0) {
        throw new BadRequestException('retentionDays must be a positive integer.');
      }

      return new Date(Date.now() + Math.floor(days) * 24 * 60 * 60 * 1000);
    }

    const defaultRetentionDays = this.getDefaultRetentionDays();
    if (defaultRetentionDays <= 0) {
      return null;
    }

    return new Date(Date.now() + defaultRetentionDays * 24 * 60 * 60 * 1000);
  }

  private parseIsoDate(value: string) {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(`Invalid date value: ${value}`);
    }

    return parsed;
  }

  private normalizeDocumentType(documentType: string) {
    const normalized = documentType?.trim().toLowerCase();
    if (!normalized || !/^[a-z0-9._-]{2,100}$/.test(normalized)) {
      throw new BadRequestException(
        'documentType must contain only letters, numbers, dot, underscore or dash.',
      );
    }

    return normalized;
  }

  private normalizeFileName(fileName: string) {
    const normalized = basename(fileName?.trim() || '');
    if (!normalized || normalized === '.' || normalized === '..') {
      throw new BadRequestException('Invalid attachment file name.');
    }

    return normalized;
  }

  private normalizeStorageKey(storageKey: string) {
    const normalized = storageKey.replace(/\\/g, '/').replace(/^\/+/, '').trim();
    if (!normalized) {
      throw new BadRequestException('Attachment storage key is required.');
    }

    if (normalized.includes('..')) {
      throw new BadRequestException('Invalid attachment storage key.');
    }

    return normalized;
  }

  private normalizeMimeType(inputMimeType?: string) {
    return inputMimeType?.trim().toLowerCase() || 'application/octet-stream';
  }

  private normalizeExtension(extension: string) {
    const normalized = extension.trim().toLowerCase();
    return normalized || '.bin';
  }

  private getAllowedMimeTypes() {
    const configured = process.env.ATTACHMENTS_ALLOWED_MIME_TYPES?.trim();
    if (!configured) {
      return new Set(DEFAULT_ALLOWED_MIME_TYPES);
    }

    const values = configured
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter((item) => item.length > 0);

    if (!values.length) {
      return new Set(DEFAULT_ALLOWED_MIME_TYPES);
    }

    return new Set(values);
  }

  private assertAllowedMimeType(mimeType: string) {
    const allowed = this.getAllowedMimeTypes();
    if (!allowed.has(mimeType)) {
      throw new BadRequestException(`Attachment MIME type is not allowed: ${mimeType}`);
    }
  }

  private assertAllowedExtension(extension: string) {
    if (!/^\.[a-z0-9]{1,12}$/.test(extension)) {
      throw new BadRequestException(`Attachment extension is not allowed: ${extension}`);
    }
  }

  private resolveAttachmentPath(storageKey: string) {
    const normalizedKey = this.normalizeStorageKey(storageKey);
    const storageRoot = this.getAttachmentsStorageRoot();
    const resolvedPath = resolve(storageRoot, normalizedKey);
    const normalizedRoot = resolve(storageRoot);
    const relativeToRoot = relative(normalizedRoot, resolvedPath);

    if (relativeToRoot.startsWith('..') || isAbsolute(relativeToRoot)) {
      throw new BadRequestException('Attachment path escapes storage root.');
    }

    return resolvedPath;
  }

  private async assertReadableFile(filePath: string) {
    await access(filePath, constants.R_OK);
    const fileStats = await stat(filePath);
    if (!fileStats.isFile()) {
      throw new BadRequestException('Attachment target must be a file.');
    }
  }

  private appendRetentionNote(currentNotes: string | null, appended: string) {
    const normalizedCurrent = currentNotes?.trim() || '';
    const normalizedAppend = appended.trim();
    if (!normalizedCurrent) {
      return normalizedAppend;
    }

    return `${normalizedCurrent}\n${normalizedAppend}`;
  }
}
