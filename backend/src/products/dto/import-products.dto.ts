import { IsOptional, IsString } from 'class-validator';

export class ImportProductsDto {
  @IsString()
  csvContent!: string;

  @IsOptional()
  @IsString()
  createdBy?: string;
}
