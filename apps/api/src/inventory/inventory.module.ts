import { Module } from '@nestjs/common';
import { PlanningModule } from '../planning/planning.module';
import { CategoryController } from './category.controller';
import { CategoryService } from './category.service';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { TransferController } from './transfer.controller';
import { TransferService } from './transfer.service';

@Module({
  imports: [PlanningModule],
  controllers: [InventoryController, CategoryController, TransferController],
  providers: [InventoryService, CategoryService, TransferService],
})
export class InventoryModule {}
