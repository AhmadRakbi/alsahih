import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as request from 'supertest';

import { AppModule } from '../src/app.module';

jest.setTimeout(180_000);

describe('Safe Live E2E (auth flow)', () => {
  const safePassword = 'TempAuthPass#2026';
  const uniqueSuffix = Date.now().toString(36);
  const username = `auth_e2e_${uniqueSuffix}`;
  const fullName = `Auth E2E ${uniqueSuffix}`;

  let prisma: PrismaClient;
  let app: INestApplication;
  let userId = '';
  let createdRoleId = '';
  let firstSessionId = '';
  let secondSessionId = '';

  beforeAll(async () => {
    prisma = new PrismaClient();
    await prisma.$connect();

    let adminRole = await prisma.role.findFirst({
      where: {
        code: 'ADMIN',
        deletedAt: null,
      },
    });
    if (!adminRole) {
      adminRole = await prisma.role.create({
        data: {
          code: 'ADMIN',
          name: 'Administrators',
          isActive: true,
        },
      });
      createdRoleId = adminRole.id;
    }

    const passwordHash = await bcrypt.hash(safePassword, 10);
    const user = await prisma.user.create({
      data: {
        username,
        fullName,
        passwordHash,
        status: UserStatus.ACTIVE,
        userRoles: {
          create: [
            {
              roleId: adminRole.id,
            },
          ],
        },
      },
      include: {
        userRoles: true,
      },
    });
    userId = user.id;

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
    if (prisma) {
      if (secondSessionId) {
        await prisma.authSession.deleteMany({ where: { id: secondSessionId } });
      }
      if (firstSessionId) {
        await prisma.authSession.deleteMany({ where: { id: firstSessionId } });
      }
      if (userId) {
        await prisma.userRole.deleteMany({ where: { userId } });
        await prisma.authSession.deleteMany({ where: { userId } });
        await prisma.user.deleteMany({ where: { id: userId } });
      }
      if (createdRoleId) {
        await prisma.role.deleteMany({ where: { id: createdRoleId } });
      }
      await prisma.$disconnect();
    }

    if (app) {
      await app.close();
    }
  });

  it('covers login, me, sessions, refresh, logout current device, and logout all devices', async () => {
    const loginResponse = await request(app.getHttpServer()).post('/auth/login').send({
      username,
      password: safePassword,
      clientPlatform: 'DESKTOP',
      clientName: 'Safe E2E Desktop',
    });

    expect(loginResponse.status).toBe(201);
    expect(typeof loginResponse.body?.accessToken).toBe('string');
    expect(typeof loginResponse.body?.refreshToken).toBe('string');
    expect(typeof loginResponse.body?.sessionId).toBe('string');
    expect(loginResponse.body?.user?.username).toBe(username);

    const firstAccessToken = String(loginResponse.body.accessToken);
    const firstRefreshToken = String(loginResponse.body.refreshToken);
    firstSessionId = String(loginResponse.body.sessionId);

    const meResponse = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${firstAccessToken}`);

    expect(meResponse.status).toBe(200);
    expect(meResponse.body?.username).toBe(username);

    const sessionsAfterFirstLogin = await request(app.getHttpServer())
      .get('/auth/sessions')
      .set('Authorization', `Bearer ${firstAccessToken}`);

    expect(sessionsAfterFirstLogin.status).toBe(200);
    expect(sessionsAfterFirstLogin.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: firstSessionId,
          clientPlatform: 'DESKTOP',
          clientName: 'Safe E2E Desktop',
          current: true,
        }),
      ]),
    );

    const refreshResponse = await request(app.getHttpServer()).post('/auth/refresh').send({
      refreshToken: firstRefreshToken,
    });

    expect(refreshResponse.status).toBe(201);
    expect(refreshResponse.body?.sessionId).toBe(firstSessionId);
    expect(refreshResponse.body?.refreshToken).not.toBe(firstRefreshToken);

    const refreshedAccessToken = String(refreshResponse.body.accessToken);
    const refreshedRefreshToken = String(refreshResponse.body.refreshToken);

    const secondLoginResponse = await request(app.getHttpServer()).post('/auth/login').send({
      username,
      password: safePassword,
      clientPlatform: 'WEB',
      clientName: 'Safe E2E Web',
    });

    expect(secondLoginResponse.status).toBe(201);
    const secondAccessToken = String(secondLoginResponse.body.accessToken);
    const secondRefreshToken = String(secondLoginResponse.body.refreshToken);
    secondSessionId = String(secondLoginResponse.body.sessionId);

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
      .send({ allDevices: false });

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

    const refreshAfterCurrentLogout = await request(app.getHttpServer()).post('/auth/refresh').send({
      refreshToken: refreshedRefreshToken,
    });

    expect(refreshAfterCurrentLogout.status).toBe(401);

    const logoutAllResponse = await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Authorization', `Bearer ${secondAccessToken}`)
      .send({ allDevices: true });

    expect(logoutAllResponse.status).toBe(201);
    expect(logoutAllResponse.body?.success).toBe(true);

    const refreshAfterLogoutAll = await request(app.getHttpServer()).post('/auth/refresh').send({
      refreshToken: secondRefreshToken,
    });

    expect(refreshAfterLogoutAll.status).toBe(401);
  });
});
