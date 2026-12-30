import { IsOptional, IsString, IsUUID } from 'class-validator';
import { BaseListQueryDto } from '../../common/dto/base-list-query.dto';

export class QueryProductsDto extends BaseListQueryDto {
  @IsOptional()
  @IsUUID()
  productCategoryId?: string;

  @IsOptional()
  @IsUUID()
  baseUnitId?: string;

  @IsOptional()
  @IsString()
  categoryName?: string;

  @IsOptional()
  @IsString()
  origin?: string;
}
