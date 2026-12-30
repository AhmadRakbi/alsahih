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

export class ReceiptAllocationInputDto {
  @IsUUID()
  salesInvoiceId!: string;

  @IsNumberString()
  allocatedAmount!: string;
}

export class CreateReceiptVoucherDto {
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
  @Type(() => ReceiptAllocationInputDto)
  allocations?: ReceiptAllocationInputDto[];
}

export class UpdateReceiptVoucherDto extends PartialType(CreateReceiptVoucherDto) {
  @IsOptional()
  @IsUUID()
  updatedBy?: string;
}

export class QueryReceiptVouchersDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;

  @IsOptional()
  @IsUUID()
  customerId?: string;
}
