import { Module } from '@nestjs/common';
import { PostingModule } from '../posting/posting.module';
import { StockAdjustmentVouchersController } from './stock-adjustment-vouchers.controller';
import { StockAdjustmentVouchersService } from './stock-adjustment-vouchers.service';

@Module({
  imports: [PostingModule],
  controllers: [StockAdjustmentVouchersController],
  providers: [StockAdjustmentVouchersService],
})
export class StockAdjustmentVouchersModule {}
