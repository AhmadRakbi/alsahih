import { Module } from '@nestjs/common';
import { PostingModule } from '../posting/posting.module';
import { ExpenseVouchersController } from './expense-vouchers.controller';
import { ExpenseVouchersService } from './expense-vouchers.service';

@Module({
  imports: [PostingModule],
  controllers: [ExpenseVouchersController],
  providers: [ExpenseVouchersService],
})
export class ExpenseVouchersModule {}
