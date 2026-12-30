import { PartialType } from '@nestjs/mapped-types';
import { IsOptional, IsUUID } from 'class-validator';
import { CreateCashHolderDto } from './create-cash-holder.dto';

export class UpdateCashHolderDto extends PartialType(CreateCashHolderDto) {
  @IsOptional()
  @IsUUID()
  updatedBy?: string;
}
