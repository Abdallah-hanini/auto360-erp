import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { WashBookingService } from './booking.service';
import { CarWashController } from './carwash.controller';
import { WashCommissionService } from './commission.service';
import { WashOfferService } from './offer.service';
import { WashReportService } from './report.service';
import { WashMaterialsService } from './materials.service';
import { WashOrderService } from './order.service';
import { WashSetupService } from './setup.service';
import { WashBillingService } from './wash-billing.service';

@Module({
  imports: [BillingModule],
  controllers: [CarWashController],
  providers: [
    WashSetupService,
    WashOrderService,
    WashBillingService,
    WashMaterialsService,
    WashCommissionService,
    WashReportService,
    WashOfferService,
    WashBookingService,
  ],
  exports: [WashReportService],
})
export class CarWashModule {}
