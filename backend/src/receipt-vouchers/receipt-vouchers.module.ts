import { Module } from '@nestjs/common';
import { PostingModule } from '../posting/posting.module';
import { ReceiptVouchersController } from './receipt-vouchers.controller';
import { ReceiptVouchersService } from './receipt-vouchers.service';

@Module({
  imports: [PostingModule],
  controllers: [ReceiptVouchersController],
  providers: [ReceiptVouchersService],
})
export class ReceiptVouchersModule {}
