import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import * as request from 'supertest';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('AuthController (integration)', () => {
  let app: INestApplication;

  const authServiceMock = {
    login: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
    me: jest.fn(),
    listSessions: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: authServiceMock,
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use((req: Request & { user?: unknown }, _res: Response, next: NextFunction) => {
      const encodedUser = req.headers['x-test-user'];

      if (typeof encodedUser === 'string' && encodedUser.trim()) {
        req.user = JSON.parse(encodedUser);
      }

      next();
    });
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
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects login when password is too short', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        username: 'admin',
        password: '123',
      })
      .expect(400);
  });

  it('forwards login payload with client metadata to service', async () => {
    authServiceMock.login.mockResolvedValue({
      accessToken: 'access-token',
      refreshToken: 'refresh-token-value-that-is-long-enough',
      sessionId: 'session-1',
    });

    await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        username: 'admin',
        password: 'StrongPass#2026',
        clientPlatform: 'DESKTOP',
        clientName: 'Electron Desktop',
      })
      .expect(201);

    expect(authServiceMock.login).toHaveBeenCalledWith(
      expect.objectContaining({
        username: 'admin',
        password: 'StrongPass#2026',
        clientPlatform: 'DESKTOP',
        clientName: 'Electron Desktop',
      }),
    );
  });

  it('rejects refresh when token is too short', async () => {
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({
        refreshToken: 'short-token',
      })
      .expect(400);
  });

  it('forwards refresh token to service', async () => {
    authServiceMock.refresh.mockResolvedValue({
      accessToken: 'next-access-token',
    });

    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({
        refreshToken: 'refresh-token-value-that-is-long-enough',
      })
      .expect(201);

    expect(authServiceMock.refresh).toHaveBeenCalledWith('refresh-token-value-that-is-long-enough');
  });

  it('forwards current user and allDevices flag to logout service', async () => {
    authServiceMock.logout.mockResolvedValue({ success: true });

    await request(app.getHttpServer())
      .post('/auth/logout')
      .set(
        'x-test-user',
        JSON.stringify({
          sub: 'user-1',
          sessionId: 'session-1',
        }),
      )
      .send({
        allDevices: true,
      })
      .expect(201);

    expect(authServiceMock.logout).toHaveBeenCalledWith('user-1', 'session-1', true);
  });

  it('forwards current user id to me service', async () => {
    authServiceMock.me.mockResolvedValue({
      id: 'user-1',
      username: 'admin',
    });

    await request(app.getHttpServer())
      .get('/auth/me')
      .set(
        'x-test-user',
        JSON.stringify({
          sub: 'user-1',
          username: 'admin',
          roles: ['ADMIN'],
        }),
      )
      .expect(200);

    expect(authServiceMock.me).toHaveBeenCalledWith('user-1');
  });

  it('forwards current user id and session id to sessions service', async () => {
    authServiceMock.listSessions.mockResolvedValue([]);

    await request(app.getHttpServer())
      .get('/auth/sessions')
      .set(
        'x-test-user',
        JSON.stringify({
          sub: 'user-1',
          sessionId: 'session-1',
        }),
      )
      .expect(200);

    expect(authServiceMock.listSessions).toHaveBeenCalledWith('user-1', 'session-1');
  });
});
