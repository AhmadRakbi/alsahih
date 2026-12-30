import { Module } from '@nestjs/common';
import { PostingModule } from '../posting/posting.module';
import { InventoryCountDocumentsController } from './inventory-count-documents.controller';
import { InventoryCountDocumentsService } from './inventory-count-documents.service';

@Module({
  imports: [PostingModule],
  controllers: [InventoryCountDocumentsController],
  providers: [InventoryCountDocumentsService],
})
export class InventoryCountDocumentsModule {}
