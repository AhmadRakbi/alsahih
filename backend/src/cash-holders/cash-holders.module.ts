import { Module } from '@nestjs/common';
import { CashHoldersController } from './cash-holders.controller';
import { CashHoldersService } from './cash-holders.service';

@Module({
  controllers: [CashHoldersController],
  providers: [CashHoldersService],
  exports: [CashHoldersService],
})
export class CashHoldersModule {}
