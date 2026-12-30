import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class CreateVehicleDto {
  @IsString()
  code!: string;

  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  plateNo?: string;

  @IsUUID()
  storageLocationId!: string;

  @IsUUID()
  cashHolderId!: string;

  @IsOptional()
  @IsUUID()
  defaultSalesRepId?: string;

  @IsOptional()
  @IsUUID()
  defaultDriverId?: string;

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
