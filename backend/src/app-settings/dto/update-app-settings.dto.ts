import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class UpdateAppSettingsDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  appName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  appTagline?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  logoUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  logoDayUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  logoNightUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  supportPhone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(150)
  supportEmail?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  baseCurrency?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  enabledCurrencies?: string[];

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  usdToSypRate?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  eurToSypRate?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  tryToSypRate?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  timezone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  dateFormat?: string;

  @IsOptional()
  @IsString()
  invoiceFooter?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  salesInvoiceTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  purchaseInvoiceTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  invoiceHeaderText?: string;

  @IsOptional()
  @IsString()
  invoiceTermsText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  invoiceSignatureText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/)
  invoiceAccentColor?: string;

  @IsOptional()
  @IsBoolean()
  invoiceShowLogo?: boolean;

  @IsOptional()
  @IsBoolean()
  invoiceShowAddress?: boolean;

  @IsOptional()
  @IsBoolean()
  invoiceShowContact?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  salesInvoicePrefix?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  purchaseInvoicePrefix?: string;

  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(8)
  invoiceNumberPadding?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000000)
  lowStockAlertThreshold?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000000)
  highStockAlertThreshold?: number;

  @IsOptional()
  @IsBoolean()
  stockReminderEnabled?: boolean;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
  stockReminderStartTime?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(24)
  stockReminderIntervalHours?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(24)
  stockReminderMaxPerDay?: number;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  productsManagerPassword?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  profitReportPassword?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  currentUserPassword?: string;
}
