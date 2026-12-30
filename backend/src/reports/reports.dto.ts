import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

export enum ReportGrouping {
  DAY = 'DAY',
  WEEK = 'WEEK',
  MONTH = 'MONTH',
}

export class ReportQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  _?: string;

  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsOptional()
  @IsUUID()
  productCategoryId?: string;

  @IsOptional()
  @IsString()
  productOrigin?: string;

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
  vehicleId?: string;

  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;

  @IsOptional()
  @IsDateString()
  compareDateFrom?: string;

  @IsOptional()
  @IsDateString()
  compareDateTo?: string;

  @IsOptional()
  @IsEnum(ReportGrouping)
  groupBy?: ReportGrouping;
}

export class UpdateQuantityAlertThresholdDto {
  @IsUUID()
  productId!: string;

  @IsUUID()
  storageLocationId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  lowThreshold?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  highThreshold?: number;
}
