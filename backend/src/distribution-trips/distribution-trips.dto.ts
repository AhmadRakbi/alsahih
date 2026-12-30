import { PartialType } from '@nestjs/mapped-types';
import { TripStatus } from '@prisma/client';
import { IsDateString, IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

export class CreateDistributionTripDto {
  @IsString()
  documentNo!: string;

  @IsDateString()
  documentDate!: string;

  @IsDateString()
  postingDate!: string;

  @IsDateString()
  tripDate!: string;

  @IsUUID()
  vehicleId!: string;

  @IsUUID()
  sourceLocationId!: string;

  @IsUUID()
  salesRepId!: string;

  @IsOptional()
  @IsUUID()
  driverId?: string;

  @IsOptional()
  @IsUUID()
  routeAreaId?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsUUID()
  createdBy?: string;
}

export class UpdateDistributionTripDto extends PartialType(CreateDistributionTripDto) {
  @IsOptional()
  @IsUUID()
  updatedBy?: string;
}

export class QueryDistributionTripsDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(TripStatus)
  status?: TripStatus;

  @IsOptional()
  @IsUUID()
  vehicleId?: string;
}
