import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { createReadStream } from 'fs';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { BackupsService } from './backups.service';
import { CreateBackupDto } from './dto/create-backup.dto';
import { DownloadBackupDto } from './dto/download-backup.dto';
import { RestoreBackupDto } from './dto/restore-backup.dto';
import { RestoreUploadedBackupDto } from './dto/restore-uploaded-backup.dto';
import { UpdateCloudBackupDirectoryDto } from './dto/update-cloud-backup-directory.dto';

@Controller('backups')
@Roles('ADMIN')
export class BackupsController {
  constructor(private readonly backupsService: BackupsService) {}

  @Get('status')
  getStatus() {
    return this.backupsService.getStatus();
  }

  @Get()
  listBackups() {
    return this.backupsService.listBackups();
  }

  @Post()
  createBackup(
    @Body() dto: CreateBackupDto,
    @CurrentUser() user?: { sub?: string },
  ) {
    return this.backupsService.createBackup(dto, user?.sub);
  }

  @Post('cloud-directory')
  updateCloudBackupDirectory(
    @Body() dto: UpdateCloudBackupDirectoryDto,
    @CurrentUser() user?: { sub?: string },
  ) {
    return this.backupsService.updateCloudBackupDirectory(dto.directory, user?.sub);
  }

  @Post('restore')
  restoreBackup(
    @Body() dto: RestoreBackupDto,
    @CurrentUser() user?: { sub?: string },
  ) {
    return this.backupsService.restoreBackup(dto, user?.sub);
  }

  @Post('restore-upload')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: 100 * 1024 * 1024,
      },
      fileFilter: (_request, file, callback) => {
        const isJsonFileName = file.originalname?.toLowerCase().endsWith('.json');
        const isJsonMime =
          file.mimetype === 'application/json' ||
          file.mimetype === 'text/json' ||
          file.mimetype === 'text/plain';

        if (!isJsonFileName && !isJsonMime) {
          callback(new BadRequestException('Only JSON backup files are allowed.'), false);
          return;
        }

        callback(null, true);
      },
    }),
  )
  restoreUploadedBackup(
    @UploadedFile() file: { buffer: Buffer; originalname?: string } | undefined,
    @Body() dto: RestoreUploadedBackupDto,
    @CurrentUser() user?: { sub?: string },
  ) {
    if (!file) {
      throw new BadRequestException('Backup file is required.');
    }

    return this.backupsService.restoreUploadedBackup(
      file.buffer.toString('utf8'),
      file.originalname || 'uploaded-backup.json',
      dto.confirmationText,
      dto.restorePassword,
      user?.sub,
    );
  }

  @Get('download')
  async downloadBackup(
    @Query() query: DownloadBackupDto,
    @Res({ passthrough: true }) response: Response,
    @CurrentUser() user?: { sub?: string },
  ) {
    const { filePath, fileName } = await this.backupsService.resolveBackupFilePath(
      query.scope,
      query.fileName,
      user?.sub,
    );

    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);

    return new StreamableFile(createReadStream(filePath));
  }
}
