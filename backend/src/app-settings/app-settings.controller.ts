import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { mkdirSync } from 'fs';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { resolveUploadsPath } from '../common/utils/runtime-paths.util';
import { AppSettingsService } from './app-settings.service';
import { UpdateAppSettingsDto } from './dto/update-app-settings.dto';

function createLogoUploadInterceptor(prefix: string) {
  return FileInterceptor('file', {
    storage: diskStorage({
      destination: (_request: any, _file: any, callback: any) => {
        const targetDirectory = resolveUploadsPath('logos');
        mkdirSync(targetDirectory, { recursive: true });
        callback(null, targetDirectory);
      },
      filename: (_request: any, file: any, callback: any) => {
        const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1_000_000_000)}`;
        callback(null, `${prefix}-${uniqueSuffix}${extname(file.originalname)}`);
      },
    }),
    fileFilter: (_request: any, file: any, callback: any) => {
      if (!file.mimetype.startsWith('image/')) {
        return callback(new BadRequestException('Only image files are allowed.'), false);
      }

      callback(null, true);
    },
    limits: {
      fileSize: 5 * 1024 * 1024,
    },
  });
}

@Controller('app-settings')
@Roles('ADMIN')
export class AppSettingsController {
  constructor(private readonly appSettingsService: AppSettingsService) {}

  @Get()
  getSettings() {
    return this.appSettingsService.getSettings();
  }

  @Patch()
  updateSettings(@Body() dto: UpdateAppSettingsDto, @CurrentUser() user?: { sub?: string }) {
    return this.appSettingsService.updateSettings(dto, user?.sub);
  }

  @Post('migrate-legacy-money-to-usd')
  migrateLegacyMoneyToUsd() {
    return this.appSettingsService.migrateLegacyMoneyStorageToUsd();
  }

  @Post('logo')
  @UseInterceptors(createLogoUploadInterceptor('logo'))
  async uploadLogo(@UploadedFile() file?: any) {
    if (!file) {
      throw new BadRequestException('Logo file is required.');
    }

    const logoUrl = `/uploads/logos/${file.filename}`;
    const settings = await this.appSettingsService.updateLogoUrl(logoUrl);

    return {
      logoUrl,
      logoDayUrl: logoUrl,
      settings,
    };
  }

  @Post('logo/day')
  @UseInterceptors(createLogoUploadInterceptor('logo-day'))
  async uploadDayLogo(@UploadedFile() file?: any) {
    if (!file) {
      throw new BadRequestException('Logo file is required.');
    }

    const logoDayUrl = `/uploads/logos/${file.filename}`;
    const settings = await this.appSettingsService.updateLogoDayUrl(logoDayUrl);

    return {
      logoDayUrl,
      settings,
    };
  }

  @Post('logo/night')
  @UseInterceptors(createLogoUploadInterceptor('logo-night'))
  async uploadNightLogo(@UploadedFile() file?: any) {
    if (!file) {
      throw new BadRequestException('Logo file is required.');
    }

    const logoNightUrl = `/uploads/logos/${file.filename}`;
    const settings = await this.appSettingsService.updateLogoNightUrl(logoNightUrl);

    return {
      logoNightUrl,
      settings,
    };
  }
}
