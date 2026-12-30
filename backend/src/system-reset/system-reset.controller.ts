import { Body, Controller, Post } from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { SystemResetDto } from './system-reset.dto';
import { SystemResetService } from './system-reset.service';

@Controller('system-reset')
@Roles('ADMIN')
export class SystemResetController {
  constructor(private readonly systemResetService: SystemResetService) {}

  @Post()
  reset(@Body() dto: SystemResetDto) {
    return this.systemResetService.reset(dto.mode, dto.confirmationText);
  }
}
