import { IsString, MinLength } from 'class-validator';
import { ClientPlatform } from '@prisma/client';
import { IsEnum, IsOptional, MaxLength } from 'class-validator';

export class LoginDto {
  @IsString()
  username!: string;

  @IsString()
  @MinLength(6)
  password!: string;

  @IsOptional()
  @IsEnum(ClientPlatform)
  clientPlatform?: ClientPlatform;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  clientName?: string;
}
