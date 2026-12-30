import { IsEnum, IsOptional, IsString } from 'class-validator';
import { UserStatus } from '@prisma/client';
import { BaseListQueryDto } from '../../common/dto/base-list-query.dto';

export class QueryUsersDto extends BaseListQueryDto {
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @IsOptional()
  @IsString()
  roleCode?: string;
}
