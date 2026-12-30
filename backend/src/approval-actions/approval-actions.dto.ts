import { PartialType } from '@nestjs/mapped-types';
import { ApprovalActionType } from '@prisma/client';
import { IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

export class CreateApprovalActionDto {
  @IsString()
  documentType!: string;

  @IsUUID()
  documentId!: string;

  @IsEnum(ApprovalActionType)
  actionType!: ApprovalActionType;

  @IsOptional()
  @IsString()
  fromStatus?: string;

  @IsOptional()
  @IsString()
  toStatus?: string;

  @IsOptional()
  @IsUUID()
  actionBy?: string;

  @IsOptional()
  @IsString()
  remarks?: string;
}

export class UpdateApprovalActionDto extends PartialType(CreateApprovalActionDto) {}

export class QueryApprovalActionsDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  documentType?: string;
}
