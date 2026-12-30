import { IsString, MinLength } from 'class-validator';
import { DownloadBackupDto } from './download-backup.dto';

export class RestoreBackupDto extends DownloadBackupDto {
  @IsString()
  @MinLength(1)
  confirmationText!: string;

  @IsString()
  @MinLength(1)
  restorePassword!: string;
}
