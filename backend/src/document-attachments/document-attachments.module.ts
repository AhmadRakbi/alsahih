import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { DocumentAttachmentsController } from './document-attachments.controller';
import { DocumentAttachmentsService } from './document-attachments.service';

@Module({
  imports: [PrismaModule],
  controllers: [DocumentAttachmentsController],
  providers: [DocumentAttachmentsService],
})
export class DocumentAttachmentsModule {}
