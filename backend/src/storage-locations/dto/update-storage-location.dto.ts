import { PartialType } from '@nestjs/mapped-types';
import { IsOptional, IsUUID } from 'class-validator';
import { CreateStorageLocationDto } from './create-storage-location.dto';

export class UpdateStorageLocationDto extends PartialType(CreateStorageLocationDto) {
  @IsOptional()
  @IsUUID()
  updatedBy?: string;
}
