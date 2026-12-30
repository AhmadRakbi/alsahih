import { IsEnum, IsOptional } from 'class-validator';
import { PaymentMethodType } from '@prisma/client';
import { BaseListQueryDto } from '../../common/dto/base-list-query.dto';

export class QueryPaymentMethodsDto extends BaseListQueryDto {
  @IsOptional()
  @IsEnum(PaymentMethodType)
  methodType?: PaymentMethodType;
}
