import { CashHolderType } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class CreateCashHolderDto {
  @IsString()
  code!: string;

  @IsString()
  name!: string;

  @IsEnum(CashHolderType)
  holderType!: CashHolderType;

  @IsOptional()
  @IsUUID()
  responsibleOperatorId?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsUUID()
  createdBy?: string;
}
