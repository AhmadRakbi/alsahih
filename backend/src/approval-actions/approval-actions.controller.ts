import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  CreateApprovalActionDto,
  QueryApprovalActionsDto,
  UpdateApprovalActionDto,
} from './approval-actions.dto';
import { ApprovalActionsService } from './approval-actions.service';

@Controller('approval-actions')
export class ApprovalActionsController {
  constructor(private readonly service: ApprovalActionsService) {}

  @Post()
  create(@Body() dto: CreateApprovalActionDto) {
    return this.service.create(dto);
  }

  @Get()
  findAll(@Query() query: QueryApprovalActionsDto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateApprovalActionDto) {
    return this.service.update(id, dto);
  }
}
