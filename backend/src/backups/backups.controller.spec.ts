import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { BackupsController } from './backups.controller';
import { BackupsService } from './backups.service';

describe('BackupsController (integration)', () => {
  let app: INestApplication;

  const backupsServiceMock = {
    getStatus: jest.fn(),
    listBackups: jest.fn(),
    createBackup: jest.fn(),
    restoreBackup: jest.fn(),
    restoreUploadedBackup: jest.fn(),
    resolveBackupFilePath: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [BackupsController],
      providers: [
        {
          provide: BackupsService,
          useValue: backupsServiceMock,
        },
      ],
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
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects restore request when restorePassword is missing', async () => {
    await request(app.getHttpServer())
      .post('/backups/restore')
      .send({
        scope: 'LOCAL',
        fileName: 'backup-2026-04-14.json',
        confirmationText: 'RESTORE',
      })
      .expect(400);
  });

  it('accepts restore request with strong payload and forwards it to service', async () => {
    backupsServiceMock.restoreBackup.mockResolvedValue({
      ok: true,
      rowsInserted: 10,
    });

    await request(app.getHttpServer())
      .post('/backups/restore')
      .send({
        scope: 'LOCAL',
        fileName: 'backup-2026-04-14.json',
        confirmationText: 'RESTORE',
        restorePassword: 'RestorePass#2026',
      })
      .expect(201);

    expect(backupsServiceMock.restoreBackup).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: 'LOCAL',
        fileName: 'backup-2026-04-14.json',
        confirmationText: 'RESTORE',
        restorePassword: 'RestorePass#2026',
      }),
      undefined,
    );
  });
});
