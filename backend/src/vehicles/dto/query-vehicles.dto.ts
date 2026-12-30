import { IsOptional, IsUUID } from 'class-validator';
import { BaseListQueryDto } from '../../common/dto/base-list-query.dto';

export class QueryVehiclesDto extends BaseListQueryDto {
  @IsOptional()
  @IsUUID()
  defaultSalesRepId?: string;

  @IsOptional()
  @IsUUID()
  defaultDriverId?: string;
}
