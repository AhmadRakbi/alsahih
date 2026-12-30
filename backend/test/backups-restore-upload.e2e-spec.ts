import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { BackupsController } from '../src/backups/backups.controller';
import { BackupsService } from '../src/backups/backups.service';

describe('Backups Restore Upload (e2e)', () => {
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

  it('rejects uploaded restore request when restorePassword is missing', async () => {
    await request(app.getHttpServer())
      .post('/backups/restore-upload')
      .attach('file', Buffer.from('{"data":{}}', 'utf8'), {
        filename: 'backup.json',
        contentType: 'application/json',
      })
      .field('confirmationText', 'RESTORE')
      .expect(400);
  });

  it('accepts uploaded restore request and forwards payload to service', async () => {
    backupsServiceMock.restoreUploadedBackup.mockResolvedValue({
      ok: true,
      rowsInserted: 12,
    });

    await request(app.getHttpServer())
      .post('/backups/restore-upload')
      .attach('file', Buffer.from('{"data":{"products":[]}}', 'utf8'), {
        filename: 'backup.json',
        contentType: 'application/json',
      })
      .field('confirmationText', 'RESTORE')
      .field('restorePassword', 'RestorePass#2026')
      .expect(201);

    expect(backupsServiceMock.restoreUploadedBackup).toHaveBeenCalledWith(
      '{"data":{"products":[]}}',
      'backup.json',
      'RESTORE',
      'RestorePass#2026',
      undefined,
    );
  });
});
