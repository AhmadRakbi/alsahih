import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApproveDocumentDto, CancelDocumentDto } from '../common/dto/document-action.dto';
import {
  CreateOpeningBalanceDocumentDto,
  QueryOpeningBalanceDocumentsDto,
  UpdateOpeningBalanceDocumentDto,
} from './opening-balance-documents.dto';
import { OpeningBalanceDocumentsService } from './opening-balance-documents.service';

@Controller('opening-balance-documents')
export class OpeningBalanceDocumentsController {
  constructor(private readonly service: OpeningBalanceDocumentsService) {}

  @Post()
  create(@Body() dto: CreateOpeningBalanceDocumentDto) {
    return this.service.create(dto);
  }

  @Get()
  findAll(@Query() query: QueryOpeningBalanceDocumentsDto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateOpeningBalanceDocumentDto) {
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
