import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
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
import {
  CreateDocumentAttachmentDto,
  QueryDocumentAttachmentsDto,
  RunAttachmentRetentionDto,
  UploadDocumentAttachmentDto,
  UpdateDocumentAttachmentDto,
} from './document-attachments.dto';
import { DocumentAttachmentsService } from './document-attachments.service';
import type { DocumentAttachmentAccessContext } from './document-attachments.service';

@Controller('document-attachments')
export class DocumentAttachmentsController {
  constructor(private readonly service: DocumentAttachmentsService) {}

  @Post()
  create(
    @Body() dto: CreateDocumentAttachmentDto,
    @CurrentUser() user?: DocumentAttachmentAccessContext,
  ) {
    return this.service.create(dto, user);
  }

  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: 50 * 1024 * 1024,
      },
      fileFilter: (_request, file, callback) => {
        if (!file.originalname?.trim()) {
          callback(new BadRequestException('Attachment file name is required.'), false);
          return;
        }

        callback(null, true);
      },
    }),
  )
  upload(
    @UploadedFile() file: { buffer: Buffer; originalname?: string; mimetype?: string } | undefined,
    @Body() dto: UploadDocumentAttachmentDto,
    @CurrentUser() user?: DocumentAttachmentAccessContext,
  ) {
    if (!file) {
      throw new BadRequestException('Attachment file is required.');
    }

    return this.service.upload(file, dto, user);
  }

  @Get()
  findAll(
    @Query() query: QueryDocumentAttachmentsDto,
    @CurrentUser() user?: DocumentAttachmentAccessContext,
  ) {
    return this.service.findAll(query, user);
  }

  @Get(':id')
  findOne(
    @Param('id') id: string,
    @CurrentUser() user?: DocumentAttachmentAccessContext,
  ) {
    return this.service.findOne(id, user);
  }

  @Get(':id/download')
  async download(
    @Param('id') id: string,
    @CurrentUser() user: DocumentAttachmentAccessContext | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    const attachment = await this.service.resolveDownload(id, user);

    response.setHeader('Content-Type', attachment.mimeType || 'application/octet-stream');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${attachment.fileName}"`,
    );

    return new StreamableFile(createReadStream(attachment.filePath));
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateDocumentAttachmentDto,
    @CurrentUser() user?: DocumentAttachmentAccessContext,
  ) {
    return this.service.update(id, dto, user);
  }

  @Delete(':id')
  @Roles('ADMIN')
  remove(
    @Param('id') id: string,
    @CurrentUser() user?: { sub?: string },
  ) {
    return this.service.remove(id, user?.sub);
  }

  @Post('retention/run')
  @Roles('ADMIN')
  runRetention(
    @Body() dto: RunAttachmentRetentionDto,
    @CurrentUser() user?: { sub?: string },
  ) {
    return this.service.runRetentionPolicy(dto.batchSize, user?.sub);
  }
}
