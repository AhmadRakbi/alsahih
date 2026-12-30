import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SequencesService } from './sequences.service';
import type { SequenceAccessContext } from './sequences.service';

@Controller('sequences')
export class SequencesController {
  constructor(private readonly sequencesService: SequencesService) {}

  @Get('next')
  getNextValue(
    @Query('resourceKey') resourceKey: string,
    @Query('fieldName') fieldName: string,
    @Query('currentValue') currentValue?: string,
    @CurrentUser() user?: SequenceAccessContext,
  ) {
    return this.sequencesService.getNextValue(resourceKey, fieldName, currentValue, user);
  }
}
