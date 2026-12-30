import { PartialType } from '@nestjs/mapped-types';
import { DocumentStatus } from '@prisma/client';
import { IsDateString, IsEnum, IsNumberString, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

export class CreateVehicleSettlementDto {
  @IsString()
  documentNo!: string;

  @IsDateString()
  documentDate!: string;

  @IsDateString()
  postingDate!: string;

  @IsUUID()
  distributionTripId!: string;

  @IsUUID()
  vehicleId!: string;

  @IsOptional()
  @IsUUID()
  salesRepId?: string;

  @IsOptional()
  @IsNumberString()
  expectedCashAmount?: string;

  @IsOptional()
  @IsNumberString()
  actualCashAmount?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsUUID()
  createdBy?: string;
}

export class UpdateVehicleSettlementDto extends PartialType(CreateVehicleSettlementDto) {
  @IsOptional()
  @IsUUID()
  updatedBy?: string;
}

export class QueryVehicleSettlementsDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;
}
