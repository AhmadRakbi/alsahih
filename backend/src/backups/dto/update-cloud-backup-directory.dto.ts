import { IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateCloudBackupDirectoryDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  directory?: string;
}
