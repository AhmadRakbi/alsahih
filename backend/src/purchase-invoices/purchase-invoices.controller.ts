import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApproveDocumentDto, CancelDocumentDto } from '../common/dto/document-action.dto';
import {
  CreatePurchaseInvoiceDto,
  PurchasePriceHintQueryDto,
  QueryPurchaseInvoicesDto,
  UpdatePurchaseInvoiceDto,
} from './purchase-invoices.dto';
import { PurchaseInvoicesService } from './purchase-invoices.service';

@Controller('purchase-invoices')
export class PurchaseInvoicesController {
  constructor(private readonly service: PurchaseInvoicesService) {}

  @Post()
  create(@Body() dto: CreatePurchaseInvoiceDto) {
    return this.service.create(dto);
  }

  @Get()
  findAll(@Query() query: QueryPurchaseInvoicesDto) {
    return this.service.findAll(query);
  }

  @Get('price-hint')
  getPriceHint(@Query() query: PurchasePriceHintQueryDto) {
    return this.service.getPriceHint(query.supplierId, query.productId);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdatePurchaseInvoiceDto) {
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
