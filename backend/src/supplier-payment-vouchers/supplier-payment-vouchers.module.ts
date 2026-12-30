import { Module } from '@nestjs/common';
import { PostingModule } from '../posting/posting.module';
import { SupplierPaymentVouchersController } from './supplier-payment-vouchers.controller';
import { SupplierPaymentVouchersService } from './supplier-payment-vouchers.service';

@Module({
  imports: [PostingModule],
  controllers: [SupplierPaymentVouchersController],
  providers: [SupplierPaymentVouchersService],
})
export class SupplierPaymentVouchersModule {}
