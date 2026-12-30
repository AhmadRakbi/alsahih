import { PartialType } from '@nestjs/mapped-types';
import { AdjustmentDirection, DocumentStatus } from '@prisma/client';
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

export class StockAdjustmentLineInputDto {
  @IsUUID()
  productId!: string;

  @IsUUID()
  unitId!: string;

  @IsEnum(AdjustmentDirection)
  adjustmentDirection!: AdjustmentDirection;

  @IsNumberString()
  qty!: string;

  @IsOptional()
  @IsNumberString()
  unitCost?: string;
}

export class CreateStockAdjustmentVoucherDto {
  @IsString()
  documentNo!: string;

  @IsDateString()
  documentDate!: string;

  @IsDateString()
  postingDate!: string;

  @IsUUID()
  storageLocationId!: string;

  @IsOptional()
  @IsUUID()
  distributionTripId?: string;

  @IsUUID()
  reasonCodeId!: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsUUID()
  createdBy?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StockAdjustmentLineInputDto)
  lines!: StockAdjustmentLineInputDto[];
}

export class UpdateStockAdjustmentVoucherDto extends PartialType(CreateStockAdjustmentVoucherDto) {
  @IsOptional()
  @IsUUID()
  updatedBy?: string;
}

export class QueryStockAdjustmentVouchersDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;
}
