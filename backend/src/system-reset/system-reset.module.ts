import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '../prisma/prisma.module';
import { SystemResetController } from './system-reset.controller';
import { SystemResetService } from './system-reset.service';

@Module({
  imports: [ConfigModule, PrismaModule],
  controllers: [SystemResetController],
  providers: [SystemResetService],
})
export class SystemResetModule {}
