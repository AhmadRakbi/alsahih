import { IsOptional, IsString, IsUUID } from 'class-validator';

export class ApproveDocumentDto {
  @IsOptional()
  @IsUUID()
  approvedBy?: string;
}

export class CancelDocumentDto {
  @IsOptional()
  @IsUUID()
  cancelledBy?: string;

  @IsOptional()
  @IsString()
  reason?: string;
}
