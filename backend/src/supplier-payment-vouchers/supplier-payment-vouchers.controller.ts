import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApproveDocumentDto, CancelDocumentDto } from '../common/dto/document-action.dto';
import {
  CreateSupplierPaymentVoucherDto,
  QuerySupplierPaymentVouchersDto,
  UpdateSupplierPaymentVoucherDto,
} from './supplier-payment-vouchers.dto';
import { SupplierPaymentVouchersService } from './supplier-payment-vouchers.service';

@Controller('supplier-payment-vouchers')
export class SupplierPaymentVouchersController {
  constructor(private readonly service: SupplierPaymentVouchersService) {}

  @Post()
  create(@Body() dto: CreateSupplierPaymentVoucherDto) {
    return this.service.create(dto);
  }

  @Get()
  findAll(@Query() query: QuerySupplierPaymentVouchersDto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateSupplierPaymentVoucherDto) {
    return this.service.update(id, dto);
  }

  @Post(':id/approve')
  approve(@Param('id') id: string, @Body() dto?: ApproveDocumentDto) {
    return this.service.approve(id, dto?.approvedBy);
  }

  @Post(':id/cancel')
  cancel(@Param('id') id: string, @Body() dto?: CancelDocumentDto) {
    return this.service.cancel(id, dto?.cancelledBy);
  }
}
