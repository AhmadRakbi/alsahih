import { Module } from '@nestjs/common';
import { VehicleSettlementsController } from './vehicle-settlements.controller';
import { VehicleSettlementsService } from './vehicle-settlements.service';

@Module({
  controllers: [VehicleSettlementsController],
  providers: [VehicleSettlementsService],
})
export class VehicleSettlementsModule {}
