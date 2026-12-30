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

export class SupplierPaymentAllocationInputDto {
  @IsUUID()
  purchaseInvoiceId!: string;

  @IsNumberString()
  allocatedAmount!: string;
}

export class CreateSupplierPaymentVoucherDto {
  @IsString()
  documentNo!: string;

  @IsDateString()
  documentDate!: string;

  @IsDateString()
  postingDate!: string;

  @IsUUID()
  supplierId!: string;

  @IsUUID()
  cashHolderId!: string;

  @IsUUID()
  paymentMethodId!: string;

  @IsOptional()
  @IsString()
  referenceNo?: string;

  @IsNumberString()
  totalAmount!: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsUUID()
  createdBy?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SupplierPaymentAllocationInputDto)
  allocations?: SupplierPaymentAllocationInputDto[];
}

export class UpdateSupplierPaymentVoucherDto extends PartialType(CreateSupplierPaymentVoucherDto) {
  @IsOptional()
  @IsUUID()
  updatedBy?: string;
}

export class QuerySupplierPaymentVouchersDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;

  @IsOptional()
  @IsUUID()
  supplierId?: string;
}
