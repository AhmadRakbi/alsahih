import { PartialType } from '@nestjs/mapped-types';
import { DocumentStatus, PaymentStatus } from '@prisma/client';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

export class PurchaseInvoiceLineInputDto {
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

export class CreatePurchaseInvoiceDto {
  @IsOptional()
  @IsString()
  documentNo?: string;

  @IsDateString()
  documentDate!: string;

  @IsOptional()
  @IsDateString()
  postingDate?: string;

  @IsUUID()
  supplierId!: string;

  @IsUUID()
  storageLocationId!: string;

  @IsOptional()
  @IsString()
  supplierInvoiceNo?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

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
  @IsString()
  notes?: string;

  @IsOptional()
  @IsUUID()
  createdBy?: string;

  @IsOptional()
  @IsIn(['UNPAID', 'PARTIAL', 'PAID'])
  paymentEntryMode?: 'UNPAID' | 'PARTIAL' | 'PAID';

  @IsOptional()
  @IsNumberString()
  paidAmount?: string;

  @IsOptional()
  @IsUUID()
  cashHolderId?: string;

  @IsOptional()
  @IsUUID()
  paymentMethodId?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseInvoiceLineInputDto)
  lines!: PurchaseInvoiceLineInputDto[];
}

export class UpdatePurchaseInvoiceDto extends PartialType(CreatePurchaseInvoiceDto) {
  @IsOptional()
  @IsUUID()
  updatedBy?: string;
}

export class QueryPurchaseInvoicesDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;

  @IsOptional()
  @IsEnum(PaymentStatus)
  paymentStatus?: PaymentStatus;

  @IsOptional()
  @IsUUID()
  supplierId?: string;
}

export class PurchasePriceHintQueryDto {
  @IsUUID()
  supplierId!: string;

  @IsUUID()
  productId!: string;
}
