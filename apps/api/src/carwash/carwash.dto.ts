import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  WASH_ACTIONS,
  WASH_QC_MODES,
  WASH_SERVICE_KINDS,
  WASH_SHEET_ROWS,
  WASH_STATUSES,
  WASH_VEHICLE_CLASSES,
} from '@erp/validation';
import { InvoiceDto } from '../billing/billing.dto';

const classes = [...WASH_VEHICLE_CLASSES];
const kinds = [...WASH_SERVICE_KINDS];
const modes = [...WASH_QC_MODES];
const statuses = [...WASH_STATUSES];
const actions = [...WASH_ACTIONS];
const maybeText = { nullable: true, type: String } as const;
const maybeNumber = { nullable: true, type: Number } as const;
const sheetRow = { nullable: true, type: String, enum: [...WASH_SHEET_ROWS] } as const;

export class WashHoursDto {
  @ApiProperty({ example: '08:00' }) opens!: string;
  @ApiProperty({ example: '22:00' }) closes!: string;
  @ApiProperty({ type: [Number], description: 'Weekdays without bookings, 0 = Sunday' })
  closedDays!: number[];
}
export class SaveWashHoursDto extends WashHoursDto {
  @ApiProperty() version!: number;
}
export class WashBookingStationDto {
  @ApiProperty() id!: string;
  @ApiProperty() label!: string;
}
export class WashBookingDayDto {
  @ApiProperty() date!: string;
  @ApiProperty() open!: boolean;
  @ApiProperty() booked!: number;
}
export class WashBookingDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['booked', 'arrived', 'cancelled', 'no_show'] }) status!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ example: '10:30', description: 'On the company’s clock' }) time!: string;
  @ApiProperty() minutes!: number;
  @ApiProperty() plate!: string;
  @ApiProperty() vehicleName!: string;
  @ApiProperty() customerName!: string;
  @ApiProperty() customerPhone!: string;
  @ApiProperty({ enum: classes }) vehicleClass!: string;
  @ApiProperty({ type: [String] }) serviceNames!: string[];
  @ApiProperty({ type: [String] }) serviceNamesAr!: string[];
  @ApiProperty() stationId!: string;
  @ApiProperty() stationLabel!: string;
  @ApiProperty(maybeText) notes!: string | null;
  @ApiProperty(maybeText) cancelledReason!: string | null;
  @ApiProperty(maybeText) washOrderId!: string | null;
  @ApiProperty(maybeText) washOrderNumber!: string | null;
  @ApiProperty({ type: [String], description: 'arrive, reschedule, cancel, no_show' }) actions!: string[];
}
export class WashCalendarDto {
  @ApiProperty() branchId!: string;
  @ApiProperty() date!: string;
  @ApiProperty() today!: string;
  @ApiProperty({ example: 'QAR' }) currency!: string;
  @ApiProperty() settingVersion!: number;
  @ApiProperty({ type: WashHoursDto, nullable: true }) hours!: WashHoursDto | null;
  @ApiProperty() canBook!: boolean;
  @ApiProperty() canSetup!: boolean;
  @ApiProperty({ type: [WashBookingStationDto] }) stations!: WashBookingStationDto[];
  @ApiProperty({ type: [WashBookingDayDto], description: 'The week of the date, Sunday first' })
  week!: WashBookingDayDto[];
  @ApiProperty({ type: [WashBookingDto] }) bookings!: WashBookingDto[];
}
export class CreateWashBookingDto {
  @ApiProperty() vehicleId!: string;
  @ApiProperty({ enum: classes }) vehicleClass!: string;
  @ApiProperty({ type: [String] }) serviceIds!: string[];
  @ApiProperty({ example: '2026-12-10' }) date!: string;
  @ApiProperty({ example: '10:30' }) time!: string;
  @ApiPropertyOptional({ description: 'A station id or "auto"' }) stationId?: string;
  @ApiPropertyOptional(maybeText) notes?: string | null;
}
export class WashBookingActionDto {
  @ApiProperty({ enum: ['reschedule', 'arrive', 'no_show', 'cancel'] }) action!: string;
  @ApiProperty() version!: number;
  @ApiPropertyOptional() date?: string;
  @ApiPropertyOptional() time?: string;
  @ApiPropertyOptional() stationId?: string;
  @ApiPropertyOptional() reason?: string;
}

export class WashServiceNameDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty(maybeText) nameAr!: string | null;
}
export class WashCommissionRuleDto {
  @ApiProperty() id!: string;
  @ApiProperty({ ...maybeText, description: 'Empty: every service without its own rule' })
  serviceName!: string | null;
  @ApiProperty(maybeText) serviceNameAr!: string | null;
  @ApiProperty({ enum: ['fixed', 'percent'] }) kind!: string;
  @ApiProperty({ example: '12.5' }) value!: string;
  @ApiProperty() effectiveFrom!: string;
  @ApiProperty() inForce!: boolean;
  @ApiProperty() createdByName!: string;
}
export class WashCommissionRulesDto {
  @ApiProperty() canManage!: boolean;
  @ApiProperty() today!: string;
  @ApiProperty({ type: [WashServiceNameDto] }) services!: WashServiceNameDto[];
  @ApiProperty({ type: [WashCommissionRuleDto], description: 'Newest first' })
  rules!: WashCommissionRuleDto[];
}
export class CreateWashCommissionRuleDto {
  @ApiPropertyOptional(maybeText) serviceId?: string | null;
  @ApiProperty({ enum: ['fixed', 'percent'] }) kind!: string;
  @ApiProperty({ example: '2.50' }) value!: string;
  @ApiProperty({ example: '2026-12-10' }) effectiveFrom!: string;
}
export class WashStaffEarningDto {
  @ApiProperty() userId!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ description: 'Washes completed in the period' }) washes!: number;
  @ApiProperty({ nullable: true, type: Number }) averageMinutes!: number | null;
  @ApiProperty({ description: 'Washes that failed a quality check' }) sentBack!: number;
  @ApiProperty() amount!: string;
}
export class WashCommissionEntryDto {
  @ApiProperty() orderId!: string;
  @ApiProperty() orderNumber!: string;
  @ApiProperty() date!: string;
  @ApiProperty() serviceName!: string;
  @ApiProperty() serviceNameAr!: string;
  @ApiProperty() staffName!: string;
  @ApiProperty({ enum: ['fixed', 'percent'] }) ruleKind!: string;
  @ApiProperty() ruleValue!: string;
  @ApiProperty() base!: string;
  @ApiProperty() total!: string;
  @ApiProperty() sharers!: number;
  @ApiProperty() amount!: string;
}
export class WashCommissionReportDto {
  @ApiProperty() from!: string;
  @ApiProperty() to!: string;
  @ApiProperty({ example: 'QAR' }) currency!: string;
  @ApiProperty({ description: 'False: only the caller’s own' }) everyone!: boolean;
  @ApiProperty() total!: string;
  @ApiProperty({ type: [WashStaffEarningDto] }) staff!: WashStaffEarningDto[];
  @ApiProperty() entryCount!: number;
  @ApiProperty({ type: [WashCommissionEntryDto], description: 'Newest first, at most 500' })
  entries!: WashCommissionEntryDto[];
}

export class WashLiveVehicleDto {
  @ApiProperty() orderId!: string;
  @ApiProperty() orderNumber!: string;
  @ApiProperty() plate!: string;
  @ApiProperty() status!: string;
  @ApiProperty() branchCode!: string;
  @ApiProperty() since!: string;
}
export class WashNowDto {
  @ApiProperty() waiting!: number;
  @ApiProperty() washing!: number;
  @ApiProperty() quality!: number;
  @ApiProperty() ready!: number;
  @ApiProperty({ type: [WashLiveVehicleDto], description: 'Open orders, oldest first' })
  vehicles!: WashLiveVehicleDto[];
}
export class WashDayCountDto {
  @ApiProperty() date!: string;
  @ApiProperty() taken!: number;
  @ApiProperty() completed!: number;
  @ApiProperty() cancelled!: number;
}
export class WashHourCountDto {
  @ApiProperty() hour!: number;
  @ApiProperty() orders!: number;
}
export class WashStationUseDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiProperty() branchCode!: string;
  @ApiProperty() washes!: number;
  @ApiProperty() busyMinutes!: number;
  @ApiProperty({ ...maybeText, description: 'Empty when the branch has no wash hours' })
  utilisationPct!: string | null;
}
export class WashOperationsDto {
  @ApiProperty() taken!: number;
  @ApiProperty() completed!: number;
  @ApiProperty() cancelled!: number;
  @ApiProperty() servicesCompleted!: number;
  @ApiProperty(maybeNumber) averageWaitMinutes!: number | null;
  @ApiProperty(maybeNumber) averageServiceMinutes!: number | null;
  @ApiProperty({ type: [WashDayCountDto] }) byDay!: WashDayCountDto[];
  @ApiProperty({ type: [WashHourCountDto] }) byHour!: WashHourCountDto[];
  @ApiProperty({ type: [WashStationUseDto] }) stations!: WashStationUseDto[];
}
export class WashServiceSoldDto {
  @ApiProperty() name!: string;
  @ApiProperty() nameAr!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() quantity!: number;
}
export class WashTopCustomerDto {
  @ApiProperty() name!: string;
  @ApiProperty() visits!: number;
  @ApiProperty(maybeText) spent!: string | null;
  @ApiProperty({ ...maybeText, description: 'All car wash sales to them, ever' }) lifetime!: string | null;
}
export class WashCustomersDto {
  @ApiProperty() served!: number;
  @ApiProperty() returning!: number;
  @ApiProperty() new!: number;
  @ApiProperty({ description: 'Came more than once in the period' }) repeat!: number;
  @ApiProperty(maybeText) averageVisits!: string | null;
  @ApiProperty(maybeText) averageSpend!: string | null;
  @ApiProperty({ type: [WashTopCustomerDto] }) top!: WashTopCustomerDto[];
}
export class WashSalesDayDto {
  @ApiProperty() date!: string;
  @ApiProperty() sales!: string;
}
export class WashSalesMonthDto {
  @ApiProperty() month!: string;
  @ApiProperty() sales!: string;
}
export class WashSalesServiceDto {
  @ApiProperty() name!: string;
  @ApiProperty() nameAr!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() amount!: string;
}
export class WashMoneyDto {
  @ApiProperty({ description: 'Invoices less credit notes, without tax' }) sales!: string;
  @ApiProperty() invoices!: number;
  @ApiProperty() creditNotes!: number;
  @ApiProperty() refunds!: string;
  @ApiProperty(maybeText) averageOrderValue!: string | null;
  @ApiProperty(maybeText) discounts!: string | null;
  @ApiProperty(maybeText) tax!: string | null;
  @ApiProperty({ ...maybeText, description: 'Cost of consumables issued to washes' })
  consumables!: string | null;
  @ApiProperty({ ...maybeText, description: 'Sales less consumables; labour is not counted' })
  margin!: string | null;
  @ApiProperty({ ...maybeText, description: 'What those invoices posted to the wash revenue account' })
  accountRevenue!: string | null;
  @ApiProperty({ nullable: true, type: Boolean }) reconciled!: boolean | null;
  @ApiProperty({ ...maybeText, description: 'The wash revenue account; whole-company reports only' })
  ledgerRevenue!: string | null;
  @ApiProperty(maybeText) otherEntries!: string | null;
  @ApiProperty({ type: [WashSalesDayDto] }) byDay!: WashSalesDayDto[];
  @ApiProperty({ type: [WashSalesMonthDto] }) byMonth!: WashSalesMonthDto[];
  @ApiProperty({ type: [WashSalesServiceDto] }) byService!: WashSalesServiceDto[];
  @ApiProperty({ description: 'Sales of washes with nobody assigned' }) unassigned!: string;
}
export class WashStaffFigureDto {
  @ApiProperty() userId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() washes!: number;
  @ApiProperty(maybeNumber) averageMinutes!: number | null;
  @ApiProperty({ ...maybeText, description: 'Their equal share of the sales they washed' })
  revenue!: string | null;
  @ApiProperty(maybeText) commission!: string | null;
}
export class WashStaffChoiceDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}
export class WashReportOptionsDto {
  @ApiProperty({ type: [WashServiceNameDto] }) services!: WashServiceNameDto[];
  @ApiProperty({ type: [WashStaffChoiceDto] }) staff!: WashStaffChoiceDto[];
}
export class WashReportDto {
  @ApiProperty() from!: string;
  @ApiProperty() to!: string;
  @ApiProperty({ example: 'QAR' }) currency!: string;
  @ApiProperty() asOf!: string;
  @ApiProperty({ type: WashNowDto }) now!: WashNowDto;
  @ApiProperty({ type: WashOperationsDto }) operations!: WashOperationsDto;
  @ApiProperty({ type: [WashServiceSoldDto], description: 'Most sold first' })
  services!: WashServiceSoldDto[];
  @ApiProperty({ type: WashCustomersDto }) customers!: WashCustomersDto;
  @ApiProperty({ type: WashMoneyDto, nullable: true, description: 'Empty without financial reporting' })
  money!: WashMoneyDto | null;
  @ApiProperty({ type: [WashStaffFigureDto] }) staff!: WashStaffFigureDto[];
  @ApiProperty({ type: WashReportOptionsDto }) options!: WashReportOptionsDto;
}

export class WashOfferDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['promotion', 'visits', 'points'] }) kind!: string;
  @ApiProperty() name!: string;
  @ApiProperty(maybeText) nameAr!: string | null;
  @ApiProperty() percent!: string;
  @ApiProperty({ type: WashServiceNameDto, nullable: true, description: 'Empty: the whole order' })
  service!: WashServiceNameDto | null;
  @ApiProperty({ type: WashServiceNameDto, nullable: true }) earnService!: WashServiceNameDto | null;
  @ApiProperty(maybeNumber) threshold!: number | null;
  @ApiProperty(maybeText) pointsPerUnit!: string | null;
  @ApiProperty() startsOn!: string;
  @ApiProperty(maybeText) endsOn!: string | null;
  @ApiProperty({ enum: ['proposed', 'approved', 'ended'] }) status!: string;
  @ApiProperty() running!: boolean;
  @ApiProperty() createdByName!: string;
  @ApiProperty(maybeText) approvedByName!: string | null;
  @ApiProperty() canApprove!: boolean;
  @ApiProperty() canEnd!: boolean;
}
export class WashBalanceDto {
  @ApiProperty() offerId!: string;
  @ApiProperty() offerName!: string;
  @ApiProperty(maybeText) offerNameAr!: string | null;
  @ApiProperty() customerId!: string;
  @ApiProperty() customerName!: string;
  @ApiProperty() units!: number;
}
export class WashOffersDto {
  @ApiProperty() today!: string;
  @ApiProperty() canCreate!: boolean;
  @ApiProperty({ type: [WashServiceNameDto] }) services!: WashServiceNameDto[];
  @ApiProperty({ type: [WashOfferDto], description: 'Newest first' }) offers!: WashOfferDto[];
  @ApiProperty({ type: [WashBalanceDto], description: 'Empty unless the caller runs offers; at most 200' })
  balances!: WashBalanceDto[];
}
export class WashOrderOfferDto {
  @ApiProperty() id!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() name!: string;
  @ApiProperty(maybeText) nameAr!: string | null;
  @ApiProperty() percent!: string;
  @ApiProperty(maybeNumber) balance!: number | null;
  @ApiProperty(maybeNumber) threshold!: number | null;
  @ApiProperty() applied!: boolean;
  @ApiProperty({ ...maybeText, enum: ['service', 'balance'] }) blocked!: string | null;
  @ApiProperty() canApply!: boolean;
}
export class WashOrderOffersDto {
  @ApiProperty() discountVersion!: number;
  @ApiProperty({ type: [WashOrderOfferDto] }) offers!: WashOrderOfferDto[];
}
export class CreateWashOfferDto {
  @ApiProperty({ enum: ['promotion', 'visits', 'points'] }) kind!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional() nameAr?: string;
  @ApiProperty({ example: '100' }) percent!: string;
  @ApiPropertyOptional(maybeText) serviceId?: string | null;
  @ApiPropertyOptional(maybeText) earnServiceId?: string | null;
  @ApiPropertyOptional() threshold?: number;
  @ApiPropertyOptional() pointsPerUnit?: string;
  @ApiProperty({ example: '2026-12-10' }) startsOn!: string;
  @ApiPropertyOptional(maybeText) endsOn?: string | null;
}
export class WashOfferActionDto {
  @ApiProperty({ enum: ['approve', 'end'] }) action!: string;
}
export class ApplyWashOfferDto {
  @ApiProperty() version!: number;
  @ApiProperty() offerId!: string;
}
export class WashLoyaltyAdjustDto {
  @ApiProperty() customerId!: string;
  @ApiProperty() units!: number;
  @ApiProperty() reason!: string;
  @ApiProperty() idempotencyKey!: string;
}

export class WashPartOptionDto {
  @ApiProperty() sku!: string;
  @ApiProperty() name!: string;
  @ApiProperty(maybeText) nameAr!: string | null;
  @ApiProperty({ example: 'L' }) unit!: string;
}
export class WashRuleDto extends WashPartOptionDto {
  @ApiProperty({ example: '0.250' }) quantity!: string;
}
export class WashServiceRulesDto {
  @ApiProperty() serviceId!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ type: [WashRuleDto] }) materials!: WashRuleDto[];
}
export class WashRulesDto {
  @ApiProperty() canManage!: boolean;
  @ApiProperty({ type: [WashPartOptionDto], description: 'Active parts, only when the caller can change' })
  parts!: WashPartOptionDto[];
  @ApiProperty({ type: [WashServiceRulesDto] }) services!: WashServiceRulesDto[];
}
export class WashRuleInputDto {
  @ApiProperty() sku!: string;
  @ApiProperty({ example: '0.25' }) quantity!: string;
}
export class SaveWashRulesDto {
  @ApiProperty({ description: 'The service’s version' }) version!: number;
  @ApiProperty({ type: [WashRuleInputDto] }) materials!: WashRuleInputDto[];
}
export class WashMaterialDto extends WashRuleDto {
  @ApiProperty({ enum: ['planned', 'pending', 'issued'] }) status!: string;
  @ApiProperty({ nullable: true, type: String, enum: ['accounts', 'stock'] }) problem!: string | null;
  @ApiProperty(maybeText) movementNumber!: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Only for car wash or stock managers' })
  cost!: string | null;
}
export class WashMaterialsDto {
  @ApiProperty({ example: 'QAR' }) currency!: string;
  @ApiProperty() canIssue!: boolean;
  @ApiProperty(maybeText) totalCost!: string | null;
  @ApiProperty({ type: [WashMaterialDto] }) materials!: WashMaterialDto[];
}

export class WashPriceDto {
  @ApiProperty({ enum: classes }) vehicleClass!: string;
  @ApiProperty({ example: '30.00' }) price!: string;
}
export class WashServiceDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'BODY' }) code!: string;
  @ApiProperty() name!: string;
  @ApiProperty(maybeText) nameAr!: string | null;
  @ApiProperty({ enum: kinds }) kind!: string;
  @ApiProperty() durationMinutes!: number;
  @ApiProperty(sheetRow) sheetRow!: string | null;
  @ApiProperty() active!: boolean;
  @ApiProperty() version!: number;
  @ApiProperty({ type: [WashPriceDto], description: 'Offered to the classes listed' })
  prices!: WashPriceDto[];
  @ApiProperty({ type: [String], description: 'Packages: the services held' }) includes!: string[];
}
export class WashServiceListDto {
  @ApiProperty({ example: 'QAR' }) currency!: string;
  @ApiProperty() canManage!: boolean;
  @ApiProperty({ type: [WashServiceDto] }) services!: WashServiceDto[];
}
export class CreateWashServiceDto {
  @ApiProperty() code!: string;
  @ApiProperty({ enum: kinds }) kind!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional(maybeText) nameAr?: string | null;
  @ApiProperty() durationMinutes!: number;
  @ApiPropertyOptional(sheetRow) sheetRow?: string | null;
  @ApiProperty({ type: [WashPriceDto] }) prices!: WashPriceDto[];
  @ApiPropertyOptional({ type: [String] }) includes?: string[];
}
export class UpdateWashServiceDto {
  @ApiProperty() version!: number;
  @ApiProperty() active!: boolean;
  @ApiProperty() name!: string;
  @ApiPropertyOptional(maybeText) nameAr?: string | null;
  @ApiProperty() durationMinutes!: number;
  @ApiPropertyOptional(sheetRow) sheetRow?: string | null;
  @ApiProperty({ type: [WashPriceDto] }) prices!: WashPriceDto[];
  @ApiPropertyOptional({ type: [String] }) includes?: string[];
}

export class WashStaffDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}
export class WashStationDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'W1' }) code!: string;
  @ApiProperty() name!: string;
  @ApiProperty() active!: boolean;
  @ApiProperty() version!: number;
  @ApiProperty({ ...maybeText, description: 'The order on this station now' }) orderNumber!: string | null;
}
export class WashCardDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'CW-2026-000001' }) number!: string;
  @ApiProperty({ enum: statuses }) status!: string;
  @ApiProperty() paused!: boolean;
  @ApiProperty() version!: number;
  @ApiProperty() plate!: string;
  @ApiProperty() vehicleName!: string;
  @ApiProperty() customerName!: string;
  @ApiProperty({ enum: classes }) vehicleClass!: string;
  @ApiProperty(maybeText) stationId!: string | null;
  @ApiProperty(maybeText) stationLabel!: string | null;
  @ApiProperty({ type: [String] }) staffIds!: string[];
  @ApiProperty({ type: [String] }) staffNames!: string[];
  @ApiProperty({ type: [String] }) serviceNames!: string[];
  @ApiProperty({ type: [String], description: 'Arabic names, English where none is set' })
  serviceNamesAr!: string[];
  @ApiProperty({ example: '30.00' }) total!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ description: 'Paid in full, or free by an allowed discount' }) cleared!: boolean;
  @ApiProperty() createdAt!: string;
  @ApiProperty(maybeText) startedAt!: string | null;
  @ApiProperty({ type: [String], enum: actions, description: 'What the caller can do now' })
  actions!: string[];
}
export class WashBoardDto {
  @ApiProperty() branchId!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ enum: modes }) qcMode!: string;
  @ApiProperty({ description: '0 until the branch saves a setting' }) settingVersion!: number;
  @ApiProperty() canOrder!: boolean;
  @ApiProperty() canSetup!: boolean;
  @ApiProperty({ type: [WashStationDto], description: 'By code; inactive ones only for setup' })
  stations!: WashStationDto[];
  @ApiProperty({ type: [WashStaffDto], description: 'People who can wash here; empty unless canOrder' })
  staff!: WashStaffDto[];
  @ApiProperty({ type: [WashCardDto], description: 'Open orders and those closed today, oldest first' })
  orders!: WashCardDto[];
}
export class WashLineDto {
  @ApiProperty() name!: string;
  @ApiProperty(maybeText) nameAr!: string | null;
  @ApiProperty({ enum: kinds }) kind!: string;
  @ApiProperty() price!: string;
  @ApiProperty(sheetRow) sheetRow!: string | null;
}
export class WashEventDto {
  @ApiProperty() kind!: string;
  @ApiProperty({ enum: statuses }) toStatus!: string;
  @ApiProperty(maybeText) note!: string | null;
  @ApiProperty() actorName!: string;
  @ApiProperty() at!: string;
}
export class WashOrderDto extends WashCardDto {
  @ApiProperty() branchId!: string;
  @ApiProperty() vehicleId!: string;
  @ApiProperty() customerPhone!: string;
  @ApiProperty({ enum: modes }) qcMode!: string;
  @ApiProperty(maybeText) notes!: string | null;
  @ApiProperty(maybeText) releaseReason!: string | null;
  @ApiProperty(maybeText) cancelReason!: string | null;
  @ApiProperty({ type: [WashLineDto] }) lines!: WashLineDto[];
  @ApiProperty({ type: [WashEventDto] }) events!: WashEventDto[];
  @ApiProperty({ type: [WashStaffDto], description: 'Only when the caller can assign' })
  staffOptions!: WashStaffDto[];
  @ApiProperty({ type: [WashStationDto], description: 'Free stations, and this order’s own' })
  stationOptions!: WashStationDto[];
}
export class WashHistoryDto {
  @ApiProperty({ type: [WashCardDto], description: 'Newest first' }) orders!: WashCardDto[];
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
}
export class CreateWashStationDto {
  @ApiProperty({ example: 'W1' }) code!: string;
  @ApiProperty() name!: string;
}
export class UpdateWashStationDto {
  @ApiProperty() version!: number;
  @ApiProperty() name!: string;
  @ApiProperty() active!: boolean;
}
export class WashSettingDto {
  @ApiProperty() version!: number;
  @ApiProperty({ enum: modes }) qcMode!: string;
}
export class CreateWashOrderDto {
  @ApiProperty({ format: 'uuid' }) idempotencyKey!: string;
  @ApiProperty() vehicleId!: string;
  @ApiProperty({ enum: classes }) vehicleClass!: string;
  @ApiProperty({ type: [String] }) serviceIds!: string[];
  @ApiPropertyOptional({ type: [String] }) staffIds?: string[];
  @ApiPropertyOptional({ ...maybeText, description: 'A station id, "auto", or null to wait' })
  stationId?: string | null;
  @ApiPropertyOptional(maybeText) notes?: string | null;
}
export class WashActionDto {
  @ApiProperty({ enum: actions }) action!: string;
  @ApiProperty() version!: number;
  @ApiPropertyOptional({ type: [String], description: 'assign' }) staffIds?: string[];
  @ApiPropertyOptional({ description: 'assign: a station id or "auto"' }) stationId?: string;
  @ApiPropertyOptional({ description: 'fail, release, cancel' }) reason?: string;
}
export class WashBillingDto {
  @ApiProperty() orderId!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ description: 'Priced now, or as it would be invoiced' }) subtotal!: string;
  @ApiProperty() discountAmount!: string;
  @ApiProperty() taxAmount!: string;
  @ApiProperty() total!: string;
  @ApiProperty(maybeText) taxCode!: string | null;
  @ApiProperty() pricesIncludeTax!: boolean;
  @ApiProperty({ example: '0.0000' }) discountPct!: string;
  @ApiProperty(maybeText) discountReason!: string | null;
  @ApiProperty({ description: '0 until a discount is entered' }) discountVersion!: number;
  @ApiProperty() discountLimitPct!: string;
  @ApiProperty(maybeText) discountSetByName!: string | null;
  @ApiProperty(maybeText) discountApprovedByName!: string | null;
  @ApiProperty() discountNeedsApproval!: boolean;
  @ApiProperty({ description: 'Discounted to nothing: no invoice' }) free!: boolean;
  @ApiProperty() canDiscount!: boolean;
  @ApiProperty() canApproveDiscount!: boolean;
  @ApiProperty() canInvoice!: boolean;
  @ApiProperty() canPay!: boolean;
  @ApiProperty({ type: [String], description: 'Posting accounts still to be chosen' })
  missingAccounts!: string[];
  @ApiProperty({ ...maybeText, description: 'Owed on the standing invoice' }) balance!: string | null;
  @ApiProperty({ type: [InvoiceDto], description: 'Invoices and credit notes, newest first' })
  documents!: InvoiceDto[];
}
export class WashDiscountDto {
  @ApiProperty() version!: number;
  @ApiProperty({ example: '10' }) discountPct!: string;
  @ApiPropertyOptional({ description: 'Needed above zero' }) reason?: string;
}
export class WashDiscountApprovalDto {
  @ApiProperty() version!: number;
}
export class WashInvoiceDto {
  @ApiProperty({ description: 'The total on screen, only compared' }) total!: string;
}
