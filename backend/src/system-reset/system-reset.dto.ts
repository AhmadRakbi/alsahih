import { IsEnum, IsString } from 'class-validator';

export enum SystemResetMode {
  TRANSACTIONS_ONLY = 'TRANSACTIONS_ONLY',
  FULL_DEMO_RESET = 'FULL_DEMO_RESET',
}

export class SystemResetDto {
  @IsEnum(SystemResetMode)
  mode!: SystemResetMode;

  @IsString()
  confirmationText!: string;
}
