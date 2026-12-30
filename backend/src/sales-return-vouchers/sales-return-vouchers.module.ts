import { Module } from '@nestjs/common';
import { PostingModule } from '../posting/posting.module';
import { SalesReturnVouchersController } from './sales-return-vouchers.controller';
import { SalesReturnVouchersService } from './sales-return-vouchers.service';

@Module({
  imports: [PostingModule],
  controllers: [SalesReturnVouchersController],
  providers: [SalesReturnVouchersService],
})
export class SalesReturnVouchersModule {}
