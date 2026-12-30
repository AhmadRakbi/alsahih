import { Type } from 'class-transformer';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';
import { BaseListQueryDto } from '../../common/dto/base-list-query.dto';

export class QueryCustomersDto extends BaseListQueryDto {
  @IsOptional()
  @IsUUID()
  routeAreaId?: string;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  allowCredit?: boolean;
}
