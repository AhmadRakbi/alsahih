import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApproveDocumentDto, CancelDocumentDto } from '../common/dto/document-action.dto';
import {
  CreateStockAdjustmentVoucherDto,
  QueryStockAdjustmentVouchersDto,
  UpdateStockAdjustmentVoucherDto,
} from './stock-adjustment-vouchers.dto';
import { StockAdjustmentVouchersService } from './stock-adjustment-vouchers.service';

@Controller('stock-adjustment-vouchers')
export class StockAdjustmentVouchersController {
  constructor(private readonly service: StockAdjustmentVouchersService) {}

  @Post()
  create(@Body() dto: CreateStockAdjustmentVoucherDto) {
    return this.service.create(dto);
  }

  @Get()
  findAll(@Query() query: QueryStockAdjustmentVouchersDto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateStockAdjustmentVoucherDto) {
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
