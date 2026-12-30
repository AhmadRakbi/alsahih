import { PaymentMethodType } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreatePaymentMethodDto {
  @IsString()
  code!: string;

  @IsString()
  name!: string;

  @IsEnum(PaymentMethodType)
  methodType!: PaymentMethodType;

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
