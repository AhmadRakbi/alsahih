import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ApproveDocumentDto, CancelDocumentDto } from '../common/dto/document-action.dto';
import {
  CreateReceiptVoucherDto,
  QueryReceiptVouchersDto,
  UpdateReceiptVoucherDto,
} from './receipt-vouchers.dto';
import { ReceiptVouchersService } from './receipt-vouchers.service';
import type { ReceiptVoucherAccessContext } from './receipt-vouchers.service';

@Controller('receipt-vouchers')
export class ReceiptVouchersController {
  constructor(private readonly service: ReceiptVouchersService) {}

  @Post()
  create(
    @Body() dto: CreateReceiptVoucherDto,
    @CurrentUser() user?: ReceiptVoucherAccessContext,
  ) {
    return this.service.create(dto, user);
  }

  @Get()
  findAll(
    @Query() query: QueryReceiptVouchersDto,
    @CurrentUser() user?: ReceiptVoucherAccessContext,
  ) {
    return this.service.findAll(query, user);
  }

  @Get(':id')
  findOne(
    @Param('id') id: string,
    @CurrentUser() user?: ReceiptVoucherAccessContext,
  ) {
    return this.service.findOne(id, user);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateReceiptVoucherDto) {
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
