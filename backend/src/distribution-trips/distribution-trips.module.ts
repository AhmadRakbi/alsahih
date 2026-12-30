import { Module } from '@nestjs/common';
import { DistributionTripsController } from './distribution-trips.controller';
import { DistributionTripsService } from './distribution-trips.service';

@Module({
  controllers: [DistributionTripsController],
  providers: [DistributionTripsService],
  exports: [DistributionTripsService],
})
export class DistributionTripsModule {}
