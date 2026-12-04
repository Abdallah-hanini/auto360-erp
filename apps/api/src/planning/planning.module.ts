import { Module } from '@nestjs/common';
import { NotificationModule } from '../notifications/notification.module';
import { ReportingModule } from '../reporting/reporting.module';
import { AlertsController, PlanningController } from './planning.controller';
import { AlertSweeper } from './alert-sweeper';
import { AlertsService } from './alerts.service';
import { PlanningService } from './planning.service';

@Module({
  imports: [ReportingModule, NotificationModule],
  controllers: [PlanningController, AlertsController],
  providers: [PlanningService, AlertSweeper, AlertsService],
  exports: [AlertSweeper, PlanningService],
})
export class PlanningModule {}
