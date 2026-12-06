import { Module } from '@nestjs/common';
import { CarWashModule } from '../carwash/carwash.module';
import { ReportingModule } from '../reporting/reporting.module';
import { ExportBuilders } from './builders';
import { ExportController } from './export.controller';
import { ExportQueue } from './export.queue';
import { ExportService } from './export.service';

@Module({
  imports: [ReportingModule, CarWashModule],
  controllers: [ExportController],
  providers: [ExportService, ExportBuilders, ExportQueue],
  exports: [ExportService, ExportQueue],
})
export class ExportModule {}
