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

export class SalesReturnLineInputDto {
  @IsUUID()
  sourceSalesInvoiceLineId!: string;

  @IsUUID()
  productId!: string;

  @IsUUID()
  unitId!: string;

  @IsNumberString()
  qty!: string;

  @IsNumberString()
  unitPrice!: string;

  @IsOptional()
  @IsUUID()
  reasonCodeId?: string;
}

export class CreateSalesReturnVoucherDto {
  @IsString()
  documentNo!: string;

  @IsDateString()
  documentDate!: string;

  @IsDateString()
  postingDate!: string;

  @IsUUID()
  customerId!: string;

  @IsOptional()
  @IsUUID()
  distributionTripId?: string;

  @IsUUID()
  sourceSalesInvoiceId!: string;

  @IsUUID()
  returnLocationId!: string;

  @IsOptional()
  @IsUUID()
  reasonCodeId?: string;

  @IsNumberString()
  totalAmount!: string;

  @IsOptional()
  @IsNumberString()
  cashRefundAmount?: string;

  @IsOptional()
  @IsNumberString()
  creditAmount?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsUUID()
  createdBy?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SalesReturnLineInputDto)
  lines!: SalesReturnLineInputDto[];
}

export class UpdateSalesReturnVoucherDto extends PartialType(CreateSalesReturnVoucherDto) {
  @IsOptional()
  @IsUUID()
  updatedBy?: string;
}

export class QuerySalesReturnVouchersDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;

  @IsOptional()
  @IsUUID()
  customerId?: string;
}
