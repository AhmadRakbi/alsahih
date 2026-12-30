import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ApproveDocumentDto, CancelDocumentDto } from '../common/dto/document-action.dto';
import {
  CreateSalesInvoiceDto,
  SalesPriceHintQueryDto,
  QuerySalesInvoicesDto,
  UpdateSalesInvoiceDto,
} from './sales-invoices.dto';
import { SalesInvoicesService } from './sales-invoices.service';
import type { SalesInvoiceAccessContext } from './sales-invoices.service';

@Controller('sales-invoices')
export class SalesInvoicesController {
  constructor(private readonly service: SalesInvoicesService) {}

  @Post()
  create(
    @Body() dto: CreateSalesInvoiceDto,
    @CurrentUser() user?: SalesInvoiceAccessContext,
  ) {
    return this.service.create(dto, user);
  }

  @Get()
  findAll(
    @Query() query: QuerySalesInvoicesDto,
    @CurrentUser() user?: SalesInvoiceAccessContext,
  ) {
    return this.service.findAll(query, user);
  }

  @Get('price-hint')
  getPriceHint(@Query() query: SalesPriceHintQueryDto) {
    return this.service.getPriceHint(query.customerId, query.productId);
  }

  @Get(':id')
  findOne(
    @Param('id') id: string,
    @CurrentUser() user?: SalesInvoiceAccessContext,
  ) {
    return this.service.findOne(id, user);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateSalesInvoiceDto) {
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
