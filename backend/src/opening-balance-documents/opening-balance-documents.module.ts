import { Module } from '@nestjs/common';
import { PostingModule } from '../posting/posting.module';
import { PrismaModule } from '../prisma/prisma.module';
import { OpeningBalanceDocumentsController } from './opening-balance-documents.controller';
import { OpeningBalanceDocumentsService } from './opening-balance-documents.service';

@Module({
  imports: [PrismaModule, PostingModule],
  controllers: [OpeningBalanceDocumentsController],
  providers: [OpeningBalanceDocumentsService],
  exports: [OpeningBalanceDocumentsService],
})
export class OpeningBalanceDocumentsModule {}
