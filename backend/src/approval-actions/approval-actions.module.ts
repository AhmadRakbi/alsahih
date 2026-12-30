import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ApprovalActionsController } from './approval-actions.controller';
import { ApprovalActionsService } from './approval-actions.service';

@Module({
  imports: [PrismaModule],
  controllers: [ApprovalActionsController],
  providers: [ApprovalActionsService],
  exports: [ApprovalActionsService],
})
export class ApprovalActionsModule {}
