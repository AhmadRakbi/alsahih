import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CashHolderType,
  DocumentStatus,
  LocationType,
  PaymentMethodType,
  PaymentStatus,
  PrismaClient,
  SalePaymentMode,
  StockMovementType,
  UserStatus,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { execSync } from 'child_process';
import { randomUUID } from 'crypto';
import { rm } from 'fs/promises';
import { resolve } from 'path';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';

const RUN_DB_E2E = process.env.RUN_DB_E2E === 'true';
const describeDb = RUN_DB_E2E ? describe : describe.skip;

jest.setTimeout(300_000);

type SeededDataset = {
  currentSalesInvoiceId: string;
};

describeDb('DB E2E (reports + backups)', () => {
  const backendRoot = resolve(__dirname, '..');
  const backupsRoot = resolve(backendRoot, 'uploads', 'backups');
  const e2eDatabaseUrl = process.env.E2E_DATABASE_URL?.trim();
  const adminPassword = 'AdminPass#2026';

  let prisma: PrismaClient;
  let app: INestApplication;
  let accessToken = '';
  let seededDataset: SeededDataset;

  beforeAll(async () => {
    if (!e2eDatabaseUrl) {
      throw new Error('E2E_DATABASE_URL is required when RUN_DB_E2E=true.');
    }

    process.env.DATABASE_URL = e2eDatabaseUrl;
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'JwtSecretForE2E#2026_ThisIsStrongEnough!';
    process.env.PRODUCT_MANAGER_PASSWORD =
      process.env.PRODUCT_MANAGER_PASSWORD || 'ProductManagerPass#2026';
    process.env.PROFIT_REPORT_PASSWORD = process.env.PROFIT_REPORT_PASSWORD || 'ProfitPass#2026';
    process.env.BACKUP_ENCRYPTION_KEY =
      process.env.BACKUP_ENCRYPTION_KEY || 'BackupEncryptionKey#2026_For_E2E_Tests_Strong!';
    process.env.BACKUP_RESTORE_PASSWORD =
      process.env.BACKUP_RESTORE_PASSWORD || 'RestorePass#2026';
    process.env.BACKUP_ALLOW_PLAINTEXT_RESTORE = 'false';

    execSync('npx prisma db push --accept-data-loss', {
      cwd: backendRoot,
      env: process.env,
      stdio: 'pipe',
    });

    prisma = new PrismaClient();
    await prisma.$connect();
    await truncatePublicTables(prisma);

    seededDataset = await seedE2eDataset(prisma, adminPassword);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    const loginResponse = await request(app.getHttpServer()).post('/auth/login').send({
      username: 'admin_e2e',
      password: adminPassword,
    });

    expect(loginResponse.status).toBe(201);
    expect(typeof loginResponse.body?.accessToken).toBe('string');
    accessToken = loginResponse.body.accessToken;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }

    if (prisma) {
      await truncatePublicTables(prisma);
      await prisma.$disconnect();
    }

    await rm(backupsRoot, { recursive: true, force: true });
  });

  it('covers date filters, P&L comparison, encrypted backup creation, and restore', async () => {
    const salesResponse = await request(app.getHttpServer())
      .get('/reports/sales-summary')
      .set('Authorization', `Bearer ${accessToken}`)
      .query({
        dateFrom: '2026-01-01',
        dateTo: '2026-01-31',
        compareDateFrom: '2025-12-01',
        compareDateTo: '2025-12-31',
      });

    expect(salesResponse.status).toBe(200);
    expect(Number(salesResponse.body?.totals?.totalAmount ?? 0)).toBe(400);
    expect(Number(salesResponse.body?.totals?.invoicesCount ?? 0)).toBe(1);
    expect(salesResponse.body?.comparison?.metrics?.totalAmount?.previous).toBe(250);
    expect(salesResponse.body?.comparison?.metrics?.totalAmount?.difference).toBe(150);

    const profitResponse = await request(app.getHttpServer())
      .get('/reports/profit-summary')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('x-profit-password', process.env.PROFIT_REPORT_PASSWORD!)
      .query({
        dateFrom: '2026-01-01',
        dateTo: '2026-01-31',
        compareDateFrom: '2025-12-01',
        compareDateTo: '2025-12-31',
      });

    expect(profitResponse.status).toBe(200);
    expect(Number(profitResponse.body?.metrics?.netSalesAmount ?? 0)).toBe(350);
    expect(Number(profitResponse.body?.metrics?.netProfitAmount ?? 0)).toBe(290);
    expect(Number(profitResponse.body?.metrics?.costOfGoodsSoldAmount ?? 0)).toBe(0);
    expect(profitResponse.body?.comparison?.metrics?.salesAmount?.previous).toBe(250);
    expect(typeof profitResponse.body?.formulas?.netProfit).toBe('string');

    const createBackupResponse = await request(app.getHttpServer())
      .post('/backups')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        target: 'LOCAL',
        note: 'DB e2e backup snapshot',
      });

    expect(createBackupResponse.status).toBe(201);
    expect(createBackupResponse.body?.ok).toBe(true);
    expect(createBackupResponse.body?.encrypted).toBe(true);
    const backupFileName = String(createBackupResponse.body?.fileName ?? '');
    expect(backupFileName).toMatch(/\.json$/i);

    const listBackupsResponse = await request(app.getHttpServer())
      .get('/backups')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(listBackupsResponse.status).toBe(200);
    const localBackups = (listBackupsResponse.body?.localBackups ?? []) as Array<Record<string, unknown>>;
    const targetBackup = localBackups.find((item) => item.fileName === backupFileName);
    expect(Boolean(targetBackup)).toBe(true);
    expect(targetBackup?.encrypted).toBe(true);

    const uploadAttachmentResponse = await request(app.getHttpServer())
      .post('/document-attachments/upload')
      .set('Authorization', `Bearer ${accessToken}`)
      .field('documentType', 'sales-invoices')
      .field('documentId', seededDataset.currentSalesInvoiceId)
      .field('notes', 'E2E secure attachment')
      .field('retentionDays', '30')
      .attach('file', Buffer.from('secure-e2e-attachment-content', 'utf8'), {
        filename: 'invoice-proof.txt',
        contentType: 'text/plain',
      });

    expect(uploadAttachmentResponse.status).toBe(201);
    const attachmentId = String(uploadAttachmentResponse.body?.id ?? '');
    expect(attachmentId).toMatch(/[0-9a-f-]{36}/i);
    expect(String(uploadAttachmentResponse.body?.storageKey ?? '')).toContain('sales-invoices/');
    expect(String(uploadAttachmentResponse.body?.contentSha256 ?? '')).toHaveLength(64);

    const downloadAttachmentResponse = await request(app.getHttpServer())
      .get(`/document-attachments/${attachmentId}/download`)
      .set('Authorization', `Bearer ${accessToken}`);

    expect(downloadAttachmentResponse.status).toBe(200);
    expect(downloadAttachmentResponse.header['content-disposition']).toContain('invoice-proof.txt');
    expect(downloadAttachmentResponse.text).toBe('secure-e2e-attachment-content');

    const setExpiredRetentionResponse = await request(app.getHttpServer())
      .patch(`/document-attachments/${attachmentId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        retentionUntil: '2020-01-01T00:00:00.000Z',
      });
    expect(setExpiredRetentionResponse.status).toBe(200);

    const runRetentionResponse = await request(app.getHttpServer())
      .post('/document-attachments/retention/run')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        batchSize: 100,
      });

    expect(runRetentionResponse.status).toBe(201);
    expect(Number(runRetentionResponse.body?.markedDeleted ?? 0)).toBeGreaterThanOrEqual(1);

    await request(app.getHttpServer())
      .get(`/document-attachments/${attachmentId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(404);

    await prisma.customer.create({
      data: {
        code: 'CUS-TEMP-E2E',
        name: 'Temporary Customer',
      },
    });
    const beforeRestoreCustomer = await prisma.customer.findFirst({
      where: { code: 'CUS-TEMP-E2E' },
      select: { id: true },
    });
    expect(Boolean(beforeRestoreCustomer)).toBe(true);

    const restoreResponse = await request(app.getHttpServer())
      .post('/backups/restore')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        scope: 'LOCAL',
        fileName: backupFileName,
        confirmationText: 'RESTORE',
        restorePassword: process.env.BACKUP_RESTORE_PASSWORD,
      });

    expect(restoreResponse.status).toBe(201);
    expect(restoreResponse.body?.ok).toBe(true);
    expect(restoreResponse.body?.source?.encrypted).toBe(true);
    expect(Number(restoreResponse.body?.rowsInserted ?? 0)).toBeGreaterThan(0);

    const afterRestoreCustomer = await prisma.customer.findFirst({
      where: { code: 'CUS-TEMP-E2E' },
      select: { id: true },
    });
    expect(afterRestoreCustomer).toBeNull();
  });
});

async function truncatePublicTables(prisma: PrismaClient) {
  const tables = await prisma.$queryRaw<Array<{ table_name: string }>>`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = DATABASE()
      AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `;

  const restorableTableNames = tables
    .map((table) => table.table_name)
    .filter((name) => /^[a-zA-Z0-9_]+$/.test(name) && name !== '_prisma_migrations');

  if (!restorableTableNames.length) {
    return;
  }

  await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
  try {
    for (const tableName of restorableTableNames) {
      await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${quoteSqlIdentifier(tableName)}`);
    }
  } finally {
    await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
  }
}

function quoteSqlIdentifier(identifier: string) {
  if (!/^[a-zA-Z0-9_]+$/.test(identifier)) {
    throw new Error(`Unsafe SQL identifier: ${identifier}`);
  }

  return `\`${identifier}\``;
}

async function seedE2eDataset(
  prisma: PrismaClient,
  plainPassword: string,
): Promise<SeededDataset> {
  const adminRole = await prisma.role.create({
    data: {
      code: 'ADMIN',
      name: 'Administrators',
      isActive: true,
    },
  });

  const passwordHash = await bcrypt.hash(plainPassword, 10);
  const adminUser = await prisma.user.create({
    data: {
      username: 'admin_e2e',
      fullName: 'E2E Admin',
      passwordHash,
      status: UserStatus.ACTIVE,
    },
  });

  await prisma.userRole.create({
    data: {
      userId: adminUser.id,
      roleId: adminRole.id,
    },
  });

  const [category, unit, storageLocation, customer, supplier, cashHolder, paymentMethod] =
    await Promise.all([
      prisma.productCategory.create({
        data: {
          code: 'CAT-E2E',
          name: 'E2E Category',
        },
      }),
      prisma.unit.create({
        data: {
          code: 'UNIT-E2E',
          name: 'Unit',
          symbol: 'u',
        },
      }),
      prisma.storageLocation.create({
        data: {
          code: 'WH-E2E',
          name: 'Warehouse E2E',
          locationType: LocationType.WAREHOUSE,
        },
      }),
      prisma.customer.create({
        data: {
          code: 'CUS-E2E',
          name: 'Customer E2E',
        },
      }),
      prisma.supplier.create({
        data: {
          code: 'SUP-E2E',
          name: 'Supplier E2E',
        },
      }),
      prisma.cashHolder.create({
        data: {
          code: 'CASH-E2E',
          name: 'Cashbox E2E',
          holderType: CashHolderType.CASHBOX,
        },
      }),
      prisma.paymentMethod.create({
        data: {
          code: 'PAY-E2E',
          name: 'Cash Method',
          methodType: PaymentMethodType.CASH,
        },
      }),
    ]);

  const product = await prisma.product.create({
    data: {
      code: 'PRD-E2E',
      name: 'Product E2E',
      productCategoryId: category.id,
      baseUnitId: unit.id,
      defaultPurchasePrice: 5,
      defaultSalePrice: 8,
      allowNegativeSale: false,
      isActive: true,
    },
  });

  await prisma.inventoryBalance.create({
    data: {
      productId: product.id,
      storageLocationId: storageLocation.id,
      qtyOnHand: 100,
    },
  });

  await prisma.stockLedgerEntry.create({
    data: {
      postingDate: new Date('2026-01-10'),
      sourceDocumentType: 'PurchaseInvoice',
      sourceDocumentId: randomUUID(),
      productId: product.id,
      storageLocationId: storageLocation.id,
      movementType: StockMovementType.PURCHASE_RECEIPT,
      qtyIn: 100,
      qtyOut: 0,
      signedQty: 100,
      unitCost: 5,
      lineValue: 500,
    },
  });

  await prisma.customerBalance.create({
    data: {
      customerId: customer.id,
      outstandingAmount: 120,
    },
  });
  await prisma.supplierBalance.create({
    data: {
      supplierId: supplier.id,
      outstandingAmount: 70,
    },
  });
  await prisma.cashBalance.create({
    data: {
      cashHolderId: cashHolder.id,
      currentAmount: 2000,
    },
  });

  const currentSalesInvoice = await prisma.salesInvoice.create({
    data: {
      documentNo: 'SI-E2E-202601',
      documentDate: new Date('2026-01-15'),
      postingDate: new Date('2026-01-15'),
      status: DocumentStatus.APPROVED,
      customerId: customer.id,
      storageLocationId: storageLocation.id,
      cashHolderId: cashHolder.id,
      paymentStatus: PaymentStatus.PAID,
      paymentMode: SalePaymentMode.CASH,
      subtotalAmount: 400,
      totalAmount: 400,
      cashAmount: 400,
      creditAmount: 0,
      settledAmount: 400,
      outstandingAmount: 0,
    },
  });

  await prisma.salesInvoice.create({
    data: {
      documentNo: 'SI-E2E-202512',
      documentDate: new Date('2025-12-15'),
      postingDate: new Date('2025-12-15'),
      status: DocumentStatus.APPROVED,
      customerId: customer.id,
      storageLocationId: storageLocation.id,
      cashHolderId: cashHolder.id,
      paymentStatus: PaymentStatus.PAID,
      paymentMode: SalePaymentMode.CASH,
      subtotalAmount: 250,
      totalAmount: 250,
      cashAmount: 250,
      creditAmount: 0,
      settledAmount: 250,
      outstandingAmount: 0,
    },
  });

  await prisma.purchaseInvoice.create({
    data: {
      documentNo: 'PI-E2E-202601',
      documentDate: new Date('2026-01-08'),
      postingDate: new Date('2026-01-08'),
      status: DocumentStatus.APPROVED,
      supplierId: supplier.id,
      storageLocationId: storageLocation.id,
      paymentStatus: PaymentStatus.PAID,
      subtotalAmount: 200,
      totalAmount: 200,
      settledAmount: 200,
      outstandingAmount: 0,
    },
  });

  await prisma.salesReturnVoucher.create({
    data: {
      documentNo: 'SR-E2E-202601',
      documentDate: new Date('2026-01-20'),
      postingDate: new Date('2026-01-20'),
      status: DocumentStatus.APPROVED,
      customerId: customer.id,
      sourceSalesInvoiceId: currentSalesInvoice.id,
      returnLocationId: storageLocation.id,
      totalAmount: 50,
      cashRefundAmount: 0,
      creditAmount: 50,
    },
  });

  await prisma.expenseVoucher.create({
    data: {
      documentNo: 'EV-E2E-202601',
      documentDate: new Date('2026-01-18'),
      postingDate: new Date('2026-01-18'),
      status: DocumentStatus.APPROVED,
      cashHolderId: cashHolder.id,
      paymentMethodId: paymentMethod.id,
      totalAmount: 60,
    },
  });

  return {
    currentSalesInvoiceId: currentSalesInvoice.id,
  };
}
