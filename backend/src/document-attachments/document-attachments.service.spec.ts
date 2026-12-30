import { BadRequestException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { constants } from 'fs';
import { access, mkdir, readFile, rm, writeFile } from 'fs/promises';
import { dirname, join, resolve } from 'path';
import { DocumentAttachmentsService } from './document-attachments.service';

function createPrismaMock() {
  return {
    $transaction: jest.fn((operations: Array<Promise<unknown>>) => Promise.all(operations)),
    documentAttachment: {
      create: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
    },
    distributionTrip: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    salesInvoice: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    receiptVoucher: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
}

describe('DocumentAttachmentsService', () => {
  const originalStorageDir = process.env.ATTACHMENTS_STORAGE_DIR;
  const originalAllowedMimeTypes = process.env.ATTACHMENTS_ALLOWED_MIME_TYPES;
  const originalRetentionDays = process.env.ATTACHMENTS_RETENTION_DAYS;

  const tempRoots: string[] = [];

  afterEach(async () => {
    restoreEnv('ATTACHMENTS_STORAGE_DIR', originalStorageDir);
    restoreEnv('ATTACHMENTS_ALLOWED_MIME_TYPES', originalAllowedMimeTypes);
    restoreEnv('ATTACHMENTS_RETENTION_DAYS', originalRetentionDays);

    while (tempRoots.length) {
      const next = tempRoots.pop();
      if (next) {
        await rm(next, { recursive: true, force: true });
      }
    }
  });

  it('uploads attachment into private storage and persists hash + retention metadata', async () => {
    const prisma = createPrismaMock();
    const service = new DocumentAttachmentsService(prisma as never);
    const relativeStorageRoot = join('tmp', 'attachment-spec', randomUUID());
    const absoluteStorageRoot = resolve(process.cwd(), relativeStorageRoot);
    tempRoots.push(absoluteStorageRoot);

    process.env.ATTACHMENTS_STORAGE_DIR = relativeStorageRoot;
    process.env.ATTACHMENTS_ALLOWED_MIME_TYPES = 'text/plain';
    process.env.ATTACHMENTS_RETENTION_DAYS = '90';

    prisma.documentAttachment.create.mockImplementation(async ({ data }) => ({
      id: randomUUID(),
      uploadedAt: new Date(),
      ...data,
    }));

    const payload = Buffer.from('secure-attachment-content', 'utf8');
    const documentId = randomUUID();
    const result = await service.upload(
      {
        buffer: payload,
        originalname: 'proof.txt',
        mimetype: 'text/plain',
      },
      {
        documentType: 'sales-invoices',
        documentId,
        notes: 'test attachment',
        retentionDays: 45,
      },
      randomUUID(),
    );

    expect(prisma.documentAttachment.create).toHaveBeenCalledTimes(1);
    const createPayload = prisma.documentAttachment.create.mock.calls[0][0].data as Record<
      string,
      unknown
    >;
    expect(String(createPayload.documentType)).toBe('sales-invoices');
    expect(String(createPayload.documentId)).toBe(documentId);
    expect(String(createPayload.storageKey)).toContain('sales-invoices/');
    expect(String(createPayload.contentSha256)).toHaveLength(64);
    expect(createPayload.retentionUntil).toBeInstanceOf(Date);

    const filePath = resolve(absoluteStorageRoot, String(createPayload.storageKey));
    const saved = await readFile(filePath);
    expect(saved.equals(payload)).toBe(true);

    expect(String((result as Record<string, unknown>).contentSha256 ?? '')).toHaveLength(64);
  });

  it('rejects disallowed MIME types', async () => {
    const prisma = createPrismaMock();
    const service = new DocumentAttachmentsService(prisma as never);
    const relativeStorageRoot = join('tmp', 'attachment-spec', randomUUID());
    const absoluteStorageRoot = resolve(process.cwd(), relativeStorageRoot);
    tempRoots.push(absoluteStorageRoot);

    process.env.ATTACHMENTS_STORAGE_DIR = relativeStorageRoot;
    process.env.ATTACHMENTS_ALLOWED_MIME_TYPES = 'text/plain';

    await expect(
      service.upload(
        {
          buffer: Buffer.from('binary', 'utf8'),
          originalname: 'malware.exe',
          mimetype: 'application/x-msdownload',
        },
        {
          documentType: 'sales-invoices',
          documentId: randomUUID(),
        },
        randomUUID(),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('purges expired attachments according to retention policy', async () => {
    const prisma = createPrismaMock();
    const service = new DocumentAttachmentsService(prisma as never);
    const relativeStorageRoot = join('tmp', 'attachment-spec', randomUUID());
    const absoluteStorageRoot = resolve(process.cwd(), relativeStorageRoot);
    tempRoots.push(absoluteStorageRoot);

    process.env.ATTACHMENTS_STORAGE_DIR = relativeStorageRoot;
    process.env.ATTACHMENTS_ALLOWED_MIME_TYPES = 'text/plain';
    process.env.ATTACHMENTS_RETENTION_DAYS = '30';

    const storageKey = 'sales-invoices/2026/01/expired.txt';
    const expiredFilePath = resolve(absoluteStorageRoot, storageKey);
    await mkdir(dirname(expiredFilePath), { recursive: true });
    await writeFile(expiredFilePath, 'expired-content', 'utf8');

    prisma.documentAttachment.findMany.mockResolvedValue([
      {
        id: randomUUID(),
        storageKey,
        filePath: storageKey,
        notes: null,
        retentionUntil: new Date('2020-01-01T00:00:00.000Z'),
        uploadedAt: new Date('2020-01-01T00:00:00.000Z'),
      },
    ]);
    prisma.documentAttachment.update.mockResolvedValue({
      id: randomUUID(),
    });

    const run = await service.runRetentionPolicy(100, randomUUID());

    expect(run.ok).toBe(true);
    expect(run.markedDeleted).toBe(1);
    expect(run.removedFiles).toBe(1);
    expect(prisma.documentAttachment.update).toHaveBeenCalledTimes(1);
    expect(prisma.documentAttachment.update.mock.calls[0][0].data.deletedAt).toBeInstanceOf(Date);

    await expect(access(expiredFilePath, constants.F_OK)).rejects.toBeDefined();
  });

  it('scopes attachment list to sales rep sales invoices through owned trips', async () => {
    const prisma = createPrismaMock();
    const service = new DocumentAttachmentsService(prisma as never);

    prisma.salesInvoice.findFirst.mockResolvedValue({ distributionTripId: 'trip-1' });
    prisma.distributionTrip.findFirst.mockResolvedValue({ id: 'trip-1' });

    await service.findAll(
      {
        documentType: 'sales-invoices',
        documentId: 'invoice-1',
      } as never,
      {
        roles: ['SALES_REP'],
        operatorId: 'operator-1',
      },
    );

    expect(prisma.salesInvoice.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'invoice-1',
        deletedAt: null,
      },
      select: { distributionTripId: true },
    });
    expect(prisma.distributionTrip.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'trip-1',
        salesRepId: 'operator-1',
        deletedAt: null,
      },
      select: { id: true },
    });
    expect(prisma.documentAttachment.findMany.mock.calls.at(-1)?.[0].where).toMatchObject({
      deletedAt: null,
      documentType: 'sales-invoices',
      documentId: 'invoice-1',
    });
  });

  it('does not list unsupported document attachment types for sales reps', async () => {
    const prisma = createPrismaMock();
    const service = new DocumentAttachmentsService(prisma as never);

    const result = await service.findAll(
      {
        documentType: 'customers',
        documentId: 'customer-1',
      } as never,
      {
        roles: ['SALES_REP'],
        operatorId: 'operator-1',
      },
    );

    expect(result.data).toEqual([]);
    expect(result.meta.total).toBe(0);
    expect(prisma.documentAttachment.count).not.toHaveBeenCalled();
  });

  it('blocks sales rep download when the attachment document is outside their trips', async () => {
    const prisma = createPrismaMock();
    const service = new DocumentAttachmentsService(prisma as never);

    prisma.documentAttachment.findFirst.mockResolvedValue({
      id: 'attachment-1',
      documentType: 'sales-invoices',
      documentId: 'invoice-1',
      fileName: 'invoice.txt',
      filePath: 'sales-invoices/invoice.txt',
      storageKey: 'sales-invoices/invoice.txt',
      mimeType: 'text/plain',
      fileSizeBytes: 12,
      contentSha256: null,
      notes: null,
      deletedAt: null,
    });
    prisma.salesInvoice.findFirst.mockResolvedValue({ distributionTripId: 'trip-1' });
    prisma.distributionTrip.findFirst.mockResolvedValue(null);

    await expect(
      service.resolveDownload('attachment-1', {
        roles: ['SALES_REP'],
        operatorId: 'operator-2',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.documentAttachment.update).not.toHaveBeenCalled();
  });

  it('allows sales rep upload only to owned receipt voucher targets', async () => {
    const prisma = createPrismaMock();
    const service = new DocumentAttachmentsService(prisma as never);
    const relativeStorageRoot = join('tmp', 'attachment-spec', randomUUID());
    const absoluteStorageRoot = resolve(process.cwd(), relativeStorageRoot);
    tempRoots.push(absoluteStorageRoot);

    process.env.ATTACHMENTS_STORAGE_DIR = relativeStorageRoot;
    process.env.ATTACHMENTS_ALLOWED_MIME_TYPES = 'text/plain';

    prisma.receiptVoucher.findFirst.mockResolvedValue({ distributionTripId: 'trip-1' });
    prisma.distributionTrip.findFirst.mockResolvedValue({ id: 'trip-1' });
    prisma.documentAttachment.create.mockImplementation(async ({ data }) => ({
      id: 'attachment-1',
      uploadedAt: new Date(),
      ...data,
    }));

    await service.upload(
      {
        buffer: Buffer.from('receipt-proof', 'utf8'),
        originalname: 'receipt.txt',
        mimetype: 'text/plain',
      },
      {
        documentType: 'receipt-vouchers',
        documentId: 'receipt-1',
      },
      {
        sub: 'user-1',
        roles: ['SALES_REP'],
        operatorId: 'operator-1',
      },
    );

    expect(prisma.receiptVoucher.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'receipt-1',
        deletedAt: null,
      },
      select: { distributionTripId: true },
    });
    expect(prisma.distributionTrip.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'trip-1',
        salesRepId: 'operator-1',
        deletedAt: null,
      },
      select: { id: true },
    });
    expect(prisma.documentAttachment.create.mock.calls[0][0].data).toMatchObject({
      documentType: 'receipt-vouchers',
      documentId: 'receipt-1',
      uploadedBy: 'user-1',
    });
  });

  it('blocks sales rep upload to document types outside Android V1 attachment scope', async () => {
    const prisma = createPrismaMock();
    const service = new DocumentAttachmentsService(prisma as never);
    const relativeStorageRoot = join('tmp', 'attachment-spec', randomUUID());
    const absoluteStorageRoot = resolve(process.cwd(), relativeStorageRoot);
    tempRoots.push(absoluteStorageRoot);

    process.env.ATTACHMENTS_STORAGE_DIR = relativeStorageRoot;
    process.env.ATTACHMENTS_ALLOWED_MIME_TYPES = 'text/plain';

    await expect(
      service.upload(
        {
          buffer: Buffer.from('customer-proof', 'utf8'),
          originalname: 'customer.txt',
          mimetype: 'text/plain',
        },
        {
          documentType: 'customers',
          documentId: 'customer-1',
        },
        {
          sub: 'user-1',
          roles: ['SALES_REP'],
          operatorId: 'operator-1',
        },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.documentAttachment.create).not.toHaveBeenCalled();
  });
});

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) {
    delete process.env[name];
    return;
  }

  process.env[name] = value;
}
