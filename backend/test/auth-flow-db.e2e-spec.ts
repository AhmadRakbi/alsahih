import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { execSync } from 'child_process';
import * as request from 'supertest';

import { AppModule } from '../src/app.module';

const RUN_DB_E2E = process.env.RUN_DB_E2E === 'true';
const describeDb = RUN_DB_E2E ? describe : describe.skip;

jest.setTimeout(300_000);

describeDb('DB E2E (auth flow)', () => {
  const backendRoot = `${__dirname}/..`;
  const e2eDatabaseUrl = process.env.E2E_DATABASE_URL?.trim();
  const adminPassword = 'AdminPass#2026';

  let prisma: PrismaClient;
  let app: INestApplication;

  beforeAll(async () => {
    if (!e2eDatabaseUrl) {
      throw new Error('E2E_DATABASE_URL is required when RUN_DB_E2E=true.');
    }

    process.env.DATABASE_URL = e2eDatabaseUrl;
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'JwtSecretForE2E#2026_ThisIsStrongEnough!';
    process.env.JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '30d';
    process.env.PRODUCT_MANAGER_PASSWORD =
      process.env.PRODUCT_MANAGER_PASSWORD || 'ProductManagerPass#2026';
    process.env.PROFIT_REPORT_PASSWORD = process.env.PROFIT_REPORT_PASSWORD || 'ProfitPass#2026';
    process.env.BACKUP_ENCRYPTION_KEY =
      process.env.BACKUP_ENCRYPTION_KEY || 'BackupEncryptionKey#2026_For_E2E_Tests_Strong!';
    process.env.BACKUP_RESTORE_PASSWORD =
      process.env.BACKUP_RESTORE_PASSWORD || 'RestorePass#2026';

    execSync('npx prisma db push --accept-data-loss', {
      cwd: backendRoot,
      env: process.env,
      stdio: 'pipe',
    });

    prisma = new PrismaClient();
    await prisma.$connect();
    await truncatePublicTables(prisma);
    await seedAuthDataset(prisma, adminPassword);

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
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }

    if (prisma) {
      await truncatePublicTables(prisma);
      await prisma.$disconnect();
    }
  });

  it('covers login, me, sessions, refresh, logout current device, and logout all devices', async () => {
    const loginResponse = await request(app.getHttpServer()).post('/auth/login').send({
      username: 'admin_e2e',
      password: adminPassword,
      clientPlatform: 'DESKTOP',
      clientName: 'E2E Desktop App',
    });

    expect(loginResponse.status).toBe(201);
    expect(typeof loginResponse.body?.accessToken).toBe('string');
    expect(typeof loginResponse.body?.refreshToken).toBe('string');
    expect(typeof loginResponse.body?.sessionId).toBe('string');
    expect(loginResponse.body?.user?.username).toBe('admin_e2e');

    const firstAccessToken = String(loginResponse.body.accessToken);
    const firstRefreshToken = String(loginResponse.body.refreshToken);
    const firstSessionId = String(loginResponse.body.sessionId);

    const meResponse = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${firstAccessToken}`);

    expect(meResponse.status).toBe(200);
    expect(meResponse.body?.username).toBe('admin_e2e');
    expect(Array.isArray(meResponse.body?.roles)).toBe(true);
    expect(meResponse.body?.roles).toContain('ADMIN');

    const sessionsAfterFirstLogin = await request(app.getHttpServer())
      .get('/auth/sessions')
      .set('Authorization', `Bearer ${firstAccessToken}`);

    expect(sessionsAfterFirstLogin.status).toBe(200);
    expect(Array.isArray(sessionsAfterFirstLogin.body)).toBe(true);
    expect(sessionsAfterFirstLogin.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: firstSessionId,
          clientPlatform: 'DESKTOP',
          clientName: 'E2E Desktop App',
          current: true,
        }),
      ]),
    );

    const refreshResponse = await request(app.getHttpServer()).post('/auth/refresh').send({
      refreshToken: firstRefreshToken,
    });

    expect(refreshResponse.status).toBe(201);
    expect(typeof refreshResponse.body?.accessToken).toBe('string');
    expect(typeof refreshResponse.body?.refreshToken).toBe('string');
    expect(refreshResponse.body?.sessionId).toBe(firstSessionId);
    expect(refreshResponse.body?.refreshToken).not.toBe(firstRefreshToken);

    const refreshedAccessToken = String(refreshResponse.body.accessToken);
    const refreshedRefreshToken = String(refreshResponse.body.refreshToken);

    const secondLoginResponse = await request(app.getHttpServer()).post('/auth/login').send({
      username: 'admin_e2e',
      password: adminPassword,
      clientPlatform: 'WEB',
      clientName: 'E2E Web App',
    });

    expect(secondLoginResponse.status).toBe(201);
    const secondAccessToken = String(secondLoginResponse.body.accessToken);
    const secondSessionId = String(secondLoginResponse.body.sessionId);

    const sessionsAfterSecondLogin = await request(app.getHttpServer())
      .get('/auth/sessions')
      .set('Authorization', `Bearer ${refreshedAccessToken}`);

    expect(sessionsAfterSecondLogin.status).toBe(200);
    expect(sessionsAfterSecondLogin.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: firstSessionId, current: true }),
        expect.objectContaining({ id: secondSessionId, clientPlatform: 'WEB', current: false }),
      ]),
    );

    const logoutCurrentResponse = await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Authorization', `Bearer ${refreshedAccessToken}`)
      .send({
        allDevices: false,
      });

    expect(logoutCurrentResponse.status).toBe(201);
    expect(logoutCurrentResponse.body?.success).toBe(true);

    const sessionsAfterCurrentLogout = await request(app.getHttpServer())
      .get('/auth/sessions')
      .set('Authorization', `Bearer ${secondAccessToken}`);

    expect(sessionsAfterCurrentLogout.status).toBe(200);
    expect(sessionsAfterCurrentLogout.body).toHaveLength(1);
    expect(sessionsAfterCurrentLogout.body[0]).toEqual(
      expect.objectContaining({
        id: secondSessionId,
        current: true,
      }),
    );

    const refreshAfterLogout = await request(app.getHttpServer()).post('/auth/refresh').send({
      refreshToken: refreshedRefreshToken,
    });

    expect(refreshAfterLogout.status).toBe(401);

    const logoutAllResponse = await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Authorization', `Bearer ${secondAccessToken}`)
      .send({
        allDevices: true,
      });

    expect(logoutAllResponse.status).toBe(201);
    expect(logoutAllResponse.body?.success).toBe(true);

    const refreshAfterLogoutAll = await request(app.getHttpServer()).post('/auth/refresh').send({
      refreshToken: String(secondLoginResponse.body.refreshToken),
    });

    expect(refreshAfterLogoutAll.status).toBe(401);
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

async function seedAuthDataset(prisma: PrismaClient, plainPassword: string) {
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
}
