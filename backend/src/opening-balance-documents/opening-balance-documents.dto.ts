import { PartialType } from '@nestjs/mapped-types';
import { CustodyDimension, DocumentStatus, OpeningBalanceTargetType } from '@prisma/client';
import {
  IsArray,
  IsBoolean,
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

export class OpeningBalanceLineInputDto {
  @IsEnum(OpeningBalanceTargetType)
  targetType!: OpeningBalanceTargetType;

  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsOptional()
  @IsUUID()
  storageLocationId?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @IsOptional()
  @IsUUID()
  cashHolderId?: string;

  @IsOptional()
  @IsUUID()
  vehicleId?: string;

  @IsOptional()
  @IsEnum(CustodyDimension)
  custodyDimension?: CustodyDimension;

  @IsOptional()
  @IsNumberString()
  signedQty?: string;

  @IsOptional()
  @IsNumberString()
  signedAmount?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateOpeningBalanceDocumentDto {
  @IsString()
  documentNo!: string;

  @IsDateString()
  documentDate!: string;

  @IsDateString()
  postingDate!: string;

  @IsDateString()
  effectiveDate!: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsUUID()
  createdBy?: string;

  @IsOptional()
  @IsBoolean()
  autoApprove?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OpeningBalanceLineInputDto)
  lines!: OpeningBalanceLineInputDto[];
}

export class UpdateOpeningBalanceDocumentDto extends PartialType(CreateOpeningBalanceDocumentDto) {
  @IsOptional()
  @IsUUID()
  updatedBy?: string;
}

export class QueryOpeningBalanceDocumentsDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;
}
