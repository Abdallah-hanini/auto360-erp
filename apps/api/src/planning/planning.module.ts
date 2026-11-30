import { Module } from '@nestjs/common';
import { ReportingModule } from '../reporting/reporting.module';
import { AlertsController, PlanningController } from './planning.controller';
import { AlertSweeper } from './alert-sweeper';
import { AlertsService } from './alerts.service';
import { PlanningService } from './planning.service';

@Module({
  imports: [ReportingModule],
  controllers: [PlanningController, AlertsController],
  providers: [PlanningService, AlertSweeper, AlertsService],
})
export class PlanningModule {}
