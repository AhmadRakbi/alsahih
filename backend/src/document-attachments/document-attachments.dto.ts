import { PartialType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import { IsDateString, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

export class CreateDocumentAttachmentDto {
  @IsString()
  documentType!: string;

  @IsUUID()
  documentId!: string;

  @IsString()
  fileName!: string;

  @IsString()
  filePath!: string;

  @IsOptional()
  @IsString()
  storageKey?: string;

  @IsOptional()
  @IsString()
  mimeType?: string;

  @IsOptional()
  @IsNumber()
  fileSizeBytes?: number;

  @IsOptional()
  @IsUUID()
  uploadedBy?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsDateString()
  retentionUntil?: string;
}

export class UpdateDocumentAttachmentDto extends PartialType(CreateDocumentAttachmentDto) {}

export class QueryDocumentAttachmentsDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  documentType?: string;

  @IsOptional()
  @IsUUID()
  documentId?: string;
}

export class UploadDocumentAttachmentDto {
  @IsString()
  documentType!: string;

  @IsUUID()
  documentId!: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3650)
  retentionDays?: number;
}

export class RunAttachmentRetentionDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5000)
  batchSize?: number;
}
