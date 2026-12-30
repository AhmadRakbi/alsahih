import { Module } from '@nestjs/common';
import { PostingModule } from '../posting/posting.module';
import { StockTransferVouchersController } from './stock-transfer-vouchers.controller';
import { StockTransferVouchersService } from './stock-transfer-vouchers.service';

@Module({
  imports: [PostingModule],
  controllers: [StockTransferVouchersController],
  providers: [StockTransferVouchersService],
})
export class StockTransferVouchersModule {}
