import { IsOptional, IsString } from 'class-validator';
import { BaseListQueryDto } from '../../common/dto/base-list-query.dto';

export class QueryPermissionsDto extends BaseListQueryDto {
  @IsOptional()
  @IsString()
  moduleName?: string;
}
