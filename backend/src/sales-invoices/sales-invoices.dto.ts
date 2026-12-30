import { PartialType } from '@nestjs/mapped-types';
import { DocumentStatus, PaymentStatus, SalePaymentMode } from '@prisma/client';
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

export class SalesInvoiceLineInputDto {
  @IsUUID()
  productId!: string;

  @IsUUID()
  unitId!: string;

  @IsNumberString()
  qty!: string;

  @IsNumberString()
  unitPrice!: string;

  @IsOptional()
  @IsNumberString()
  discountAmount?: string;
}

export class CreateSalesInvoiceDto {
  @IsOptional()
  @IsString()
  documentNo?: string;

  @IsDateString()
  documentDate!: string;

  @IsOptional()
  @IsDateString()
  postingDate?: string;

  @IsOptional()
  @IsUUID()
  distributionTripId?: string;

  @IsOptional()
  @IsUUID()
  vehicleId?: string;

  @IsOptional()
  @IsUUID()
  storageLocationId?: string;

  @IsOptional()
  @IsUUID()
  cashHolderId?: string;

  @IsUUID()
  customerId!: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsEnum(SalePaymentMode)
  paymentMode!: SalePaymentMode;

  @IsNumberString()
  subtotalAmount!: string;

  @IsOptional()
  @IsNumberString()
  discountAmount?: string;

  @IsOptional()
  @IsNumberString()
  taxAmount?: string;

  @IsNumberString()
  totalAmount!: string;

  @IsOptional()
  @IsNumberString()
  cashAmount?: string;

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
  @Type(() => SalesInvoiceLineInputDto)
  lines!: SalesInvoiceLineInputDto[];
}

export class UpdateSalesInvoiceDto extends PartialType(CreateSalesInvoiceDto) {
  @IsOptional()
  @IsUUID()
  updatedBy?: string;
}

export class QuerySalesInvoicesDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;

  @IsOptional()
  @IsEnum(PaymentStatus)
  paymentStatus?: PaymentStatus;

  @IsOptional()
  @IsUUID()
  distributionTripId?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;
}

export class SalesPriceHintQueryDto {
  @IsUUID()
  customerId!: string;

  @IsUUID()
  productId!: string;
}
