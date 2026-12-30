import { PartialType } from '@nestjs/mapped-types';
import { DocumentStatus } from '@prisma/client';
import {
  IsDateString,
  IsEnum,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

export class CreateExpenseVoucherDto {
  @IsString()
  documentNo!: string;

  @IsDateString()
  documentDate!: string;

  @IsDateString()
  postingDate!: string;

  @IsUUID()
  cashHolderId!: string;

  @IsUUID()
  paymentMethodId!: string;

  @IsOptional()
  @IsString()
  referenceNo?: string;

  @IsOptional()
  @IsString()
  beneficiaryName?: string;

  @IsOptional()
  @IsString()
  expenseCategory?: string;

  @IsNumberString()
  totalAmount!: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsUUID()
  createdBy?: string;
}

export class UpdateExpenseVoucherDto extends PartialType(CreateExpenseVoucherDto) {
  @IsOptional()
  @IsUUID()
  updatedBy?: string;
}

export class QueryExpenseVouchersDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;

  @IsOptional()
  @IsUUID()
  cashHolderId?: string;

  @IsOptional()
  @IsUUID()
  paymentMethodId?: string;
}
