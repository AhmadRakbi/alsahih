import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApproveDocumentDto, CancelDocumentDto } from '../common/dto/document-action.dto';
import {
  CreateSalesReturnVoucherDto,
  QuerySalesReturnVouchersDto,
  UpdateSalesReturnVoucherDto,
} from './sales-return-vouchers.dto';
import { SalesReturnVouchersService } from './sales-return-vouchers.service';

@Controller('sales-return-vouchers')
export class SalesReturnVouchersController {
  constructor(private readonly service: SalesReturnVouchersService) {}

  @Post()
  create(@Body() dto: CreateSalesReturnVoucherDto) {
    return this.service.create(dto);
  }

  @Get()
  findAll(@Query() query: QuerySalesReturnVouchersDto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateSalesReturnVoucherDto) {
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
