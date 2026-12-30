import { IsEnum, IsOptional } from 'class-validator';
import { OperatorType } from '@prisma/client';
import { BaseListQueryDto } from '../../common/dto/base-list-query.dto';

export class QueryOperatorsDto extends BaseListQueryDto {
  @IsOptional()
  @IsEnum(OperatorType)
  operatorType?: OperatorType;
}
