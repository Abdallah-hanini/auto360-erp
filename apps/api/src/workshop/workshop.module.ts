import { Module } from '@nestjs/common';
import { AppointmentController } from './appointment.controller';
import { AppointmentService } from './appointment.service';
import { BayController } from './bay.controller';
import { BayService } from './bay.service';
import { InspectionController, PublicInspectionController } from './inspection.controller';
import { InspectionService } from './inspection.service';
import { JobCategoryController } from './job-category.controller';
import { JobCategoryService } from './job-category.service';
import { JobController } from './job.controller';
import { JobService } from './job.service';
import { JobPartController } from './job-part.controller';
import { JobPartService } from './job-part.service';
import { LabourController } from './labour.controller';
import { LabourService } from './labour.service';

@Module({
  controllers: [
    JobController,
    JobCategoryController,
    AppointmentController,
    LabourController,
    BayController,
    JobPartController,
    InspectionController,
    PublicInspectionController,
  ],
  providers: [
    JobService,
    JobCategoryService,
    AppointmentService,
    LabourService,
    BayService,
    JobPartService,
    InspectionService,
  ],
})
export class WorkshopModule {}
