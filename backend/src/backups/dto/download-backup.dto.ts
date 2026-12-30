import { IsEnum, IsString, Matches } from 'class-validator';

export enum BackupScope {
  LOCAL = 'LOCAL',
  CLOUD = 'CLOUD',
}

export class DownloadBackupDto {
  @IsEnum(BackupScope)
  scope!: BackupScope;

  @IsString()
  @Matches(/^[a-zA-Z0-9._-]+\.json$/, {
    message: 'fileName must be a valid backup json file name.',
  })
  fileName!: string;
}
