import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ApproveDocumentDto, CancelDocumentDto } from '../common/dto/document-action.dto';
import {
  CreateDistributionTripDto,
  QueryDistributionTripsDto,
  UpdateDistributionTripDto,
} from './distribution-trips.dto';
import { DistributionTripAccessContext, DistributionTripsService } from './distribution-trips.service';

@Controller('distribution-trips')
export class DistributionTripsController {
  constructor(private readonly service: DistributionTripsService) {}

  @Post()
  create(@Body() dto: CreateDistributionTripDto) {
    return this.service.create(dto);
  }

  @Get()
  findAll(
    @Query() query: QueryDistributionTripsDto,
    @CurrentUser() user?: DistributionTripAccessContext,
  ) {
    return this.service.findAll(query, user);
  }

  @Get(':id')
  findOne(
    @Param('id') id: string,
    @CurrentUser() user?: DistributionTripAccessContext,
  ) {
    return this.service.findOne(id, user);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateDistributionTripDto) {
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
