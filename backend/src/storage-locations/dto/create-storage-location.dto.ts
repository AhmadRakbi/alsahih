import { LocationType } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class CreateStorageLocationDto {
  @IsString()
  code!: string;

  @IsString()
  name!: string;

  @IsEnum(LocationType)
  locationType!: LocationType;

  @IsOptional()
  @IsBoolean()
  allowDirectSales?: boolean;

  @IsOptional()
  @IsBoolean()
  allowNegativeStock?: boolean;

  @IsOptional()
  @IsString()
  address?: string;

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
