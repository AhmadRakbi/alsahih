import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApproveDocumentDto, CancelDocumentDto } from '../common/dto/document-action.dto';
import {
  CreateVehicleSettlementDto,
  QueryVehicleSettlementsDto,
  UpdateVehicleSettlementDto,
} from './vehicle-settlements.dto';
import { VehicleSettlementsService } from './vehicle-settlements.service';

@Controller('vehicle-settlements')
export class VehicleSettlementsController {
  constructor(private readonly service: VehicleSettlementsService) {}

  @Post()
  create(@Body() dto: CreateVehicleSettlementDto) {
    return this.service.create(dto);
  }

  @Get()
  findAll(@Query() query: QueryVehicleSettlementsDto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateVehicleSettlementDto) {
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
