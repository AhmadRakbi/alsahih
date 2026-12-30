import { PartialType } from '@nestjs/mapped-types';
import { DocumentStatus } from '@prisma/client';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

export class InventoryCountLineInputDto {
  @IsUUID()
  productId!: string;

  @IsUUID()
  unitId!: string;

  @IsOptional()
  @IsNumberString()
  systemQty?: string;

  @IsNumberString()
  countedQty!: string;

  @IsOptional()
  @IsNumberString()
  differenceQty?: string;

  @IsOptional()
  @IsNumberString()
  unitCost?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateInventoryCountDocumentDto {
  @IsString()
  documentNo!: string;

  @IsDateString()
  documentDate!: string;

  @IsDateString()
  postingDate!: string;

  @IsUUID()
  storageLocationId!: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsUUID()
  createdBy?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InventoryCountLineInputDto)
  lines!: InventoryCountLineInputDto[];
}

export class UpdateInventoryCountDocumentDto extends PartialType(CreateInventoryCountDocumentDto) {
  @IsOptional()
  @IsUUID()
  updatedBy?: string;
}

export class QueryInventoryCountDocumentsDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;

  @IsOptional()
  @IsUUID()
  storageLocationId?: string;
}

export class QueryInventoryCountSnapshotDto {
  @IsUUID()
  storageLocationId!: string;

  @IsString()
  productIds!: string;
}
