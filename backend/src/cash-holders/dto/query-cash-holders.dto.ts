import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { CashHolderType } from '@prisma/client';
import { BaseListQueryDto } from '../../common/dto/base-list-query.dto';

export class QueryCashHoldersDto extends BaseListQueryDto {
  @IsOptional()
  @IsEnum(CashHolderType)
  holderType?: CashHolderType;

  @IsOptional()
  @IsUUID()
  responsibleOperatorId?: string;
}
