import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class ManagerAuthDto {
  @IsString()
  @MinLength(1)
  password!: string;
}

export class QueryProductsManagerGridDto extends PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @Min(1)
  @Max(100)
  pageSize?: number = 50;

  @IsOptional()
  @IsUUID()
  storageLocationId?: string;
}

export class ProductsManagerRowUpdateDto {
  @IsUUID()
  productId!: string;

  @IsOptional()
  @IsNumberString()
  defaultPurchasePrice?: string;

  @IsOptional()
  @IsNumberString()
  defaultSalePrice?: string;

  @IsOptional()
  @IsNumberString()
  qtyOnHand?: string;
}

export class ProductsManagerBulkUpdateDto {
  @IsUUID()
  storageLocationId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ProductsManagerRowUpdateDto)
  updates!: ProductsManagerRowUpdateDto[];
}
