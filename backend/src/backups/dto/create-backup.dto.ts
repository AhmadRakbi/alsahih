import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export enum BackupTarget {
  LOCAL = 'LOCAL',
  CLOUD = 'CLOUD',
  BOTH = 'BOTH',
}

export class CreateBackupDto {
  @IsOptional()
  @IsEnum(BackupTarget)
  target?: BackupTarget = BackupTarget.LOCAL;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
