import { IsString, MinLength } from 'class-validator';

export class RestoreUploadedBackupDto {
  @IsString()
  @MinLength(1)
  confirmationText!: string;

  @IsString()
  @MinLength(1)
  restorePassword!: string;
}
