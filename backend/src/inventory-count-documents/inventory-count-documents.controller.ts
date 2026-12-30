import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApproveDocumentDto, CancelDocumentDto } from '../common/dto/document-action.dto';
import {
  CreateInventoryCountDocumentDto,
  QueryInventoryCountDocumentsDto,
  QueryInventoryCountSnapshotDto,
  UpdateInventoryCountDocumentDto,
} from './inventory-count-documents.dto';
import { InventoryCountDocumentsService } from './inventory-count-documents.service';

@Controller('inventory-count-documents')
export class InventoryCountDocumentsController {
  constructor(private readonly service: InventoryCountDocumentsService) {}

  @Post()
  create(@Body() dto: CreateInventoryCountDocumentDto) {
    return this.service.create(dto);
  }

  @Get()
  findAll(@Query() query: QueryInventoryCountDocumentsDto) {
    return this.service.findAll(query);
  }

  @Get('snapshot')
  snapshot(@Query() query: QueryInventoryCountSnapshotDto) {
    return this.service.snapshot(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateInventoryCountDocumentDto) {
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
