import { PartialType } from '@nestjs/mapped-types';
import { DocumentStatus, TransferPurpose } from '@prisma/client';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
  IsNumberString,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

export class StockTransferLineInputDto {
  @IsUUID()
  productId!: string;

  @IsUUID()
  unitId!: string;

  @IsNumberString()
  qty!: string;
}

export class CreateStockTransferVoucherDto {
  @IsString()
  documentNo!: string;

  @IsDateString()
  documentDate!: string;

  @IsDateString()
  postingDate!: string;

  @IsEnum(TransferPurpose)
  transferPurpose!: TransferPurpose;

  @IsOptional()
  @IsUUID()
  distributionTripId?: string;

  @IsUUID()
  sourceLocationId!: string;

  @IsUUID()
  destinationLocationId!: string;

  @IsOptional()
  @IsUUID()
  reasonCodeId?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsUUID()
  createdBy?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StockTransferLineInputDto)
  lines!: StockTransferLineInputDto[];
}

export class UpdateStockTransferVoucherDto extends PartialType(CreateStockTransferVoucherDto) {
  @IsOptional()
  @IsUUID()
  updatedBy?: string;
}

export class QueryStockTransferVouchersDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;

  @IsOptional()
  @IsEnum(TransferPurpose)
  transferPurpose?: TransferPurpose;

  @IsOptional()
  @IsUUID()
  distributionTripId?: string;
}
