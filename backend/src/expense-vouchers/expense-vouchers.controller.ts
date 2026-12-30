import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApproveDocumentDto, CancelDocumentDto } from '../common/dto/document-action.dto';
import {
  CreateExpenseVoucherDto,
  QueryExpenseVouchersDto,
  UpdateExpenseVoucherDto,
} from './expense-vouchers.dto';
import { ExpenseVouchersService } from './expense-vouchers.service';

@Controller('expense-vouchers')
export class ExpenseVouchersController {
  constructor(private readonly service: ExpenseVouchersService) {}

  @Post()
  create(@Body() dto: CreateExpenseVoucherDto) {
    return this.service.create(dto);
  }

  @Get()
  findAll(@Query() query: QueryExpenseVouchersDto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateExpenseVoucherDto) {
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
