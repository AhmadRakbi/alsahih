import { IsEnum, IsOptional } from 'class-validator';
import { LocationType } from '@prisma/client';
import { BaseListQueryDto } from '../../common/dto/base-list-query.dto';

export class QueryStorageLocationsDto extends BaseListQueryDto {
  @IsOptional()
  @IsEnum(LocationType)
  locationType?: LocationType;
}
