import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApproveDocumentDto, CancelDocumentDto } from '../common/dto/document-action.dto';
import {
  CreateStockTransferVoucherDto,
  QueryStockTransferVouchersDto,
  UpdateStockTransferVoucherDto,
} from './stock-transfer-vouchers.dto';
import { StockTransferVouchersService } from './stock-transfer-vouchers.service';

@Controller('stock-transfer-vouchers')
export class StockTransferVouchersController {
  constructor(private readonly service: StockTransferVouchersService) {}

  @Post()
  create(@Body() dto: CreateStockTransferVoucherDto) {
    return this.service.create(dto);
  }

  @Get()
  findAll(@Query() query: QueryStockTransferVouchersDto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateStockTransferVoucherDto) {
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
