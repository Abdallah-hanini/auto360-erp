import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import {
  createWashBookingSchema,
  createWashCommissionRuleSchema,
  washCommissionQuerySchema,
  washReportQuerySchema,
  applyWashOfferSchema,
  createWashOfferSchema,
  washLoyaltyAdjustSchema,
  washOfferActionSchema,
  type ApplyWashOfferInput,
  type CreateWashOfferInput,
  type WashLoyaltyAdjustInput,
  type WashOfferActionInput,
  type WashReportQuery,
  type CreateWashCommissionRuleInput,
  type WashCommissionQuery,
  createWashOrderSchema,
  washBookingActionSchema,
  washCalendarQuerySchema,
  washHoursSchema,
  type CreateWashBookingInput,
  type WashBookingActionInput,
  type WashCalendarQuery,
  type WashHoursInput,
  createWashServiceSchema,
  createWashStationSchema,
  creditNoteSchema,
  recordPaymentSchema,
  updateWashServiceSchema,
  updateWashStationSchema,
  WASH_STATUSES,
  washActionSchema,
  washDiscountApprovalSchema,
  washDiscountSchema,
  washInvoiceSchema,
  washHistoryQuerySchema,
  washMaterialsSchema,
  washSettingSchema,
  type CreateWashOrderInput,
  type CreateWashServiceInput,
  type CreateWashStationInput,
  type CreditNoteInput,
  type RecordPaymentInput,
  type WashDiscountApprovalInput,
  type WashDiscountInput,
  type WashInvoiceInput,
  type WashMaterialsInput,
  type UpdateWashServiceInput,
  type UpdateWashStationInput,
  type WashActionInput,
  type WashHistoryQuery,
  type WashSettingInput,
} from '@erp/validation';
import {
  CurrentPrincipal,
  CurrentScope,
  RequestId,
  RequirePermission,
  WriteAccess,
} from '../auth/decorators';
import type { CompanyScope, Principal } from '../auth/principal';
import { CreditNoteDto, RecordPaymentDto } from '../billing/billing.dto';
import { ZodPipe } from '../common/zod.pipe';
import {
  CreateWashBookingDto,
  CreateWashCommissionRuleDto,
  WashCommissionReportDto,
  WashReportDto,
  ApplyWashOfferDto,
  CreateWashOfferDto,
  WashLoyaltyAdjustDto,
  WashOfferActionDto,
  WashOffersDto,
  WashOrderOffersDto,
  WashCommissionRulesDto,
  CreateWashOrderDto,
  SaveWashHoursDto,
  WashBookingActionDto,
  WashCalendarDto,
  CreateWashServiceDto,
  CreateWashStationDto,
  UpdateWashServiceDto,
  UpdateWashStationDto,
  WashActionDto,
  SaveWashRulesDto,
  WashBillingDto,
  WashBoardDto,
  WashMaterialsDto,
  WashRulesDto,
  WashDiscountApprovalDto,
  WashDiscountDto,
  WashInvoiceDto,
  WashHistoryDto,
  WashOrderDto,
  WashServiceListDto,
  WashSettingDto,
} from './carwash.dto';
import { WashBookingService } from './booking.service';
import { WashCommissionService } from './commission.service';
import { WashOfferService } from './offer.service';
import { WashReportService } from './report.service';
import { WashMaterialsService } from './materials.service';
import { WashOrderService } from './order.service';
import { WashSetupService } from './setup.service';
import { WashBillingService } from './wash-billing.service';

const id404 = new ParseUUIDPipe({ errorHttpStatusCode: 404 });
const ctxOf = (p: Principal, requestId?: string) => ({ actorUserId: p.userId, requestId });

/**
 * Car wash (docs/CAR_WASH.md). Every route needs carwash.read; the services check the further
 * permission each change needs at the order's or station's branch.
 */
@ApiTags('carwash')
@ApiBearerAuth()
@ApiParam({ name: 'companyId', format: 'uuid' })
@Controller({ path: 'companies/:companyId' })
export class CarWashController {
  constructor(
    private readonly setup: WashSetupService,
    private readonly orders: WashOrderService,
    private readonly money: WashBillingService,
    private readonly materials: WashMaterialsService,
    private readonly bookings: WashBookingService,
    private readonly commissions: WashCommissionService,
    private readonly reports: WashReportService,
    private readonly offers: WashOfferService,
  ) {}

  @Get('wash-offers')
  @RequirePermission('carwash.read')
  @ApiOperation({ operationId: 'getWashOffers', summary: 'Promotions, rewards and balances' })
  @ApiOkResponse({ type: WashOffersDto })
  offerList(@CurrentScope() s: CompanyScope, @CurrentPrincipal() p: Principal) {
    return this.offers.list(s, p);
  }

  @Post('wash-offers')
  @RequirePermission('carwash.read')
  @WriteAccess(
    'workshop.pricing.manage',
    'billing.invoice.manage',
    'carwash.order.manage',
    'carwash.setup.manage',
  )
  @ApiOperation({ operationId: 'createWashOffer' })
  @ApiBody({ type: CreateWashOfferDto })
  @ApiCreatedResponse({ type: WashOffersDto })
  createOffer(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Body(new ZodPipe(createWashOfferSchema)) b: CreateWashOfferInput,
    @RequestId() rid?: string,
  ) {
    return this.offers.create(s, p, b, ctxOf(p, rid));
  }

  @Post('wash-offers/:offerId/actions')
  @HttpCode(200)
  @RequirePermission('carwash.read')
  @WriteAccess(
    'workshop.pricing.manage',
    'billing.invoice.manage',
    'carwash.order.manage',
    'carwash.setup.manage',
  )
  @ApiOperation({ operationId: 'actOnWashOffer' })
  @ApiBody({ type: WashOfferActionDto })
  @ApiOkResponse({ type: WashOffersDto })
  offerAction(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Body(new ZodPipe(washOfferActionSchema)) b: WashOfferActionInput,
    @RequestId() rid?: string,
  ) {
    return this.offers.act(s, p, offerId, b, ctxOf(p, rid));
  }

  @Post('wash-offers/:offerId/adjustments')
  @HttpCode(200)
  @RequirePermission('carwash.read')
  @WriteAccess(
    'workshop.pricing.manage',
    'billing.invoice.manage',
    'carwash.order.manage',
    'carwash.setup.manage',
  )
  @ApiOperation({ operationId: 'adjustWashRewards' })
  @ApiBody({ type: WashLoyaltyAdjustDto })
  @ApiOkResponse({ type: WashOffersDto })
  adjustRewards(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Body(new ZodPipe(washLoyaltyAdjustSchema)) b: WashLoyaltyAdjustInput,
    @RequestId() rid?: string,
  ) {
    return this.offers.adjust(s, p, offerId, b, ctxOf(p, rid));
  }

  @Get('wash-orders/:orderId/offers')
  @RequirePermission('carwash.read')
  @ApiOperation({ operationId: 'getWashOrderOffers' })
  @ApiOkResponse({ type: WashOrderOffersDto })
  orderOffers(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.offers.forOrder(s, p, orderId);
  }

  @Post('wash-orders/:orderId/offer')
  @HttpCode(200)
  @RequirePermission('carwash.read')
  @WriteAccess(
    'workshop.pricing.manage',
    'billing.invoice.manage',
    'carwash.order.manage',
    'carwash.setup.manage',
  )
  @ApiOperation({ operationId: 'applyWashOffer' })
  @ApiBody({ type: ApplyWashOfferDto })
  @ApiOkResponse({ type: WashOrderOffersDto })
  applyOffer(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body(new ZodPipe(applyWashOfferSchema)) b: ApplyWashOfferInput,
    @RequestId() rid?: string,
  ) {
    return this.offers.apply(s, p, orderId, b, ctxOf(p, rid));
  }

  @Get('wash-report')
  @RequirePermission('carwash.read')
  @ApiQuery({ name: 'from', required: false, type: String })
  @ApiQuery({ name: 'to', required: false, type: String })
  @ApiQuery({ name: 'branchId', required: false, type: String })
  @ApiQuery({ name: 'serviceId', required: false, type: String })
  @ApiQuery({ name: 'staffId', required: false, type: String })
  @ApiOperation({ operationId: 'getWashReport', summary: 'Car wash operations, money, customers and staff' })
  @ApiOkResponse({ type: WashReportDto })
  report(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Query(new ZodPipe(washReportQuerySchema)) q: WashReportQuery,
  ) {
    return this.reports.report(s, p.userId, q);
  }

  @Get('wash-commission-rules')
  @RequirePermission('carwash.read')
  @ApiOperation({ operationId: 'getWashCommissionRules' })
  @ApiOkResponse({ type: WashCommissionRulesDto })
  commissionRules(@CurrentScope() s: CompanyScope, @CurrentPrincipal() p: Principal) {
    return this.commissions.rules(s, p);
  }

  @Post('wash-commission-rules')
  @RequirePermission('carwash.read')
  @WriteAccess('carwash.setup.manage')
  @ApiOperation({ operationId: 'addWashCommissionRule' })
  @ApiBody({ type: CreateWashCommissionRuleDto })
  @ApiCreatedResponse({ type: WashCommissionRulesDto })
  addCommissionRule(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Body(new ZodPipe(createWashCommissionRuleSchema)) b: CreateWashCommissionRuleInput,
    @RequestId() rid?: string,
  ) {
    return this.commissions.addRule(s, p, b, ctxOf(p, rid));
  }

  @Get('wash-commissions')
  @RequirePermission('carwash.read')
  @ApiQuery({ name: 'from', required: false, type: String })
  @ApiQuery({ name: 'to', required: false, type: String })
  @ApiQuery({ name: 'branchId', required: false, type: String })
  @ApiOperation({ operationId: 'getWashCommissions', summary: 'Commissions and washes of a period' })
  @ApiOkResponse({ type: WashCommissionReportDto })
  commissionReport(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Query(new ZodPipe(washCommissionQuerySchema)) q: WashCommissionQuery,
  ) {
    return this.commissions.report(s, p, q);
  }

  @Get('branches/:branchId/wash-bookings')
  @RequirePermission('carwash.read')
  @ApiParam({ name: 'branchId', format: 'uuid' })
  @ApiQuery({ name: 'date', required: false, type: String, description: 'YYYY-MM-DD; today when left out' })
  @ApiOperation({ operationId: 'getWashCalendar', summary: 'Bookings of a day and its week' })
  @ApiOkResponse({ type: WashCalendarDto })
  calendar(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('branchId', id404) branchId: string,
    @Query(new ZodPipe(washCalendarQuerySchema)) q: WashCalendarQuery,
  ) {
    return this.bookings.calendar(s, p, branchId, q.date);
  }

  @Put('branches/:branchId/wash-hours')
  @RequirePermission('carwash.read')
  @WriteAccess('carwash.order.manage', 'carwash.setup.manage')
  @ApiParam({ name: 'branchId', format: 'uuid' })
  @ApiOperation({ operationId: 'saveWashHours' })
  @ApiBody({ type: SaveWashHoursDto })
  @ApiOkResponse({ type: WashCalendarDto })
  saveHours(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('branchId', id404) branchId: string,
    @Body(new ZodPipe(washHoursSchema)) b: WashHoursInput,
    @RequestId() rid?: string,
  ) {
    return this.bookings.saveHours(s, p, branchId, b, ctxOf(p, rid));
  }

  @Post('branches/:branchId/wash-bookings')
  @RequirePermission('carwash.read')
  @WriteAccess('carwash.order.manage', 'carwash.setup.manage')
  @ApiParam({ name: 'branchId', format: 'uuid' })
  @ApiOperation({ operationId: 'createWashBooking' })
  @ApiBody({ type: CreateWashBookingDto })
  @ApiCreatedResponse({ type: WashCalendarDto })
  book(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('branchId', id404) branchId: string,
    @Body(new ZodPipe(createWashBookingSchema)) b: CreateWashBookingInput,
    @RequestId() rid?: string,
  ) {
    return this.bookings.create(s, p, branchId, b, ctxOf(p, rid));
  }

  @Post('wash-bookings/:bookingId/actions')
  @HttpCode(200)
  @RequirePermission('carwash.read')
  @WriteAccess('carwash.order.manage', 'carwash.setup.manage')
  @ApiParam({ name: 'bookingId', format: 'uuid' })
  @ApiOperation({ operationId: 'actOnWashBooking', summary: 'Move, check in, cancel or mark as not shown' })
  @ApiBody({ type: WashBookingActionDto })
  @ApiOkResponse({ type: WashCalendarDto })
  actOnBooking(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('bookingId', id404) id: string,
    @Body(new ZodPipe(washBookingActionSchema)) b: WashBookingActionInput,
    @RequestId() rid?: string,
  ) {
    return this.bookings.act(s, p, id, b, ctxOf(p, rid));
  }

  @Get('wash-materials')
  @RequirePermission('carwash.read')
  @ApiOperation({ operationId: 'getWashRules', summary: 'What each service uses from stock' })
  @ApiOkResponse({ type: WashRulesDto })
  rules(@CurrentScope() s: CompanyScope, @CurrentPrincipal() p: Principal) {
    return this.materials.rules(s, p);
  }

  @Put('wash-services/:serviceId/materials')
  @RequirePermission('carwash.read')
  @WriteAccess('carwash.order.manage', 'carwash.setup.manage')
  @ApiParam({ name: 'serviceId', format: 'uuid' })
  @ApiOperation({ operationId: 'saveWashRules' })
  @ApiBody({ type: SaveWashRulesDto })
  @ApiOkResponse({ type: WashRulesDto })
  saveRules(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('serviceId', id404) id: string,
    @Body(new ZodPipe(washMaterialsSchema)) b: WashMaterialsInput,
    @RequestId() rid?: string,
  ) {
    return this.materials.saveRules(s, p, id, b, ctxOf(p, rid));
  }

  @Get('wash-orders/:orderId/materials')
  @RequirePermission('carwash.read')
  @ApiParam({ name: 'orderId', format: 'uuid' })
  @ApiOperation({ operationId: 'getWashMaterials', summary: 'Consumables of one order' })
  @ApiOkResponse({ type: WashMaterialsDto })
  orderMaterials(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('orderId', id404) id: string,
  ) {
    return this.materials.get(s, p, id);
  }

  @Post('wash-orders/:orderId/materials/issue')
  @HttpCode(200)
  @RequirePermission('carwash.read')
  @WriteAccess('carwash.order.manage', 'carwash.setup.manage')
  @ApiParam({ name: 'orderId', format: 'uuid' })
  @ApiOperation({ operationId: 'issueWashMaterials', summary: 'Record pending consumables; safe to repeat' })
  @ApiOkResponse({ type: WashMaterialsDto })
  issueMaterials(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('orderId', id404) id: string,
    @RequestId() rid?: string,
  ) {
    return this.materials.issue(s, p, id, ctxOf(p, rid));
  }

  @Get('wash-services')
  @RequirePermission('carwash.read')
  @ApiOperation({ operationId: 'listWashServices' })
  @ApiOkResponse({ type: WashServiceListDto })
  services(@CurrentScope() s: CompanyScope, @CurrentPrincipal() p: Principal) {
    return this.setup.list(s, p);
  }

  @Post('wash-services')
  @RequirePermission('carwash.read')
  @WriteAccess('carwash.setup.manage')
  @ApiOperation({ operationId: 'createWashService' })
  @ApiBody({ type: CreateWashServiceDto })
  @ApiCreatedResponse({ type: WashServiceListDto })
  createService(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Body(new ZodPipe(createWashServiceSchema)) b: CreateWashServiceInput,
    @RequestId() rid?: string,
  ) {
    return this.setup.create(s, p, b, ctxOf(p, rid));
  }

  @Patch('wash-services/:serviceId')
  @RequirePermission('carwash.read')
  @WriteAccess('carwash.setup.manage')
  @ApiParam({ name: 'serviceId', format: 'uuid' })
  @ApiOperation({ operationId: 'updateWashService' })
  @ApiBody({ type: UpdateWashServiceDto })
  @ApiOkResponse({ type: WashServiceListDto })
  updateService(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('serviceId', id404) id: string,
    @Body(new ZodPipe(updateWashServiceSchema)) b: UpdateWashServiceInput,
    @RequestId() rid?: string,
  ) {
    return this.setup.update(s, p, id, b, ctxOf(p, rid));
  }

  @Get('branches/:branchId/wash-board')
  @RequirePermission('carwash.read')
  @ApiParam({ name: 'branchId', format: 'uuid' })
  @ApiOperation({ operationId: 'getWashBoard', summary: 'Stations, open orders and those closed today' })
  @ApiOkResponse({ type: WashBoardDto })
  board(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('branchId', id404) branchId: string,
  ) {
    return this.orders.board(s, p, branchId);
  }

  @Post('branches/:branchId/wash-stations')
  @RequirePermission('carwash.read')
  @WriteAccess('carwash.order.manage', 'carwash.order.work', 'carwash.order.qc', 'carwash.setup.manage')
  @ApiParam({ name: 'branchId', format: 'uuid' })
  @ApiOperation({ operationId: 'createWashStation' })
  @ApiBody({ type: CreateWashStationDto })
  @ApiCreatedResponse({ type: WashBoardDto })
  async createStation(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('branchId', id404) branchId: string,
    @Body(new ZodPipe(createWashStationSchema)) b: CreateWashStationInput,
    @RequestId() rid?: string,
  ) {
    await this.setup.createStation(s, p, branchId, b, ctxOf(p, rid));
    return this.orders.board(s, p, branchId);
  }

  @Patch('wash-stations/:stationId')
  @RequirePermission('carwash.read')
  @WriteAccess('carwash.order.manage', 'carwash.order.work', 'carwash.order.qc', 'carwash.setup.manage')
  @ApiParam({ name: 'stationId', format: 'uuid' })
  @ApiOperation({ operationId: 'updateWashStation' })
  @ApiBody({ type: UpdateWashStationDto })
  @ApiOkResponse({ type: WashBoardDto })
  async updateStation(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('stationId', id404) id: string,
    @Body(new ZodPipe(updateWashStationSchema)) b: UpdateWashStationInput,
    @RequestId() rid?: string,
  ) {
    const branchId = await this.setup.updateStation(s, p, id, b, ctxOf(p, rid));
    return this.orders.board(s, p, branchId);
  }

  @Put('branches/:branchId/wash-setting')
  @RequirePermission('carwash.read')
  @WriteAccess('carwash.order.manage', 'carwash.order.work', 'carwash.order.qc', 'carwash.setup.manage')
  @ApiParam({ name: 'branchId', format: 'uuid' })
  @ApiOperation({ operationId: 'saveWashSetting', summary: 'Who may approve a washed car' })
  @ApiBody({ type: WashSettingDto })
  @ApiOkResponse({ type: WashBoardDto })
  async saveSetting(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('branchId', id404) branchId: string,
    @Body(new ZodPipe(washSettingSchema)) b: WashSettingInput,
    @RequestId() rid?: string,
  ) {
    await this.setup.saveSetting(s, p, branchId, b, ctxOf(p, rid));
    return this.orders.board(s, p, branchId);
  }

  @Get('branches/:branchId/wash-orders')
  @RequirePermission('carwash.read')
  @ApiParam({ name: 'branchId', format: 'uuid' })
  @ApiQuery({ name: 'status', required: false, enum: [...WASH_STATUSES] })
  @ApiQuery({ name: 'q', required: false, type: String })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiOperation({ operationId: 'listWashOrders', summary: 'Wash history of a branch' })
  @ApiOkResponse({ type: WashHistoryDto })
  history(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('branchId', id404) branchId: string,
    @Query(new ZodPipe(washHistoryQuerySchema)) q: WashHistoryQuery,
  ) {
    return this.orders.history(s, p, branchId, q);
  }

  @Post('branches/:branchId/wash-orders')
  @RequirePermission('carwash.read')
  @WriteAccess('carwash.order.manage', 'carwash.order.work', 'carwash.order.qc', 'carwash.setup.manage')
  @ApiParam({ name: 'branchId', format: 'uuid' })
  @ApiOperation({
    operationId: 'createWashOrder',
    summary: 'Take a car in; safe to repeat with the same key',
  })
  @ApiBody({ type: CreateWashOrderDto })
  @ApiCreatedResponse({ type: WashOrderDto })
  create(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('branchId', id404) branchId: string,
    @Body(new ZodPipe(createWashOrderSchema)) b: CreateWashOrderInput,
    @RequestId() rid?: string,
  ) {
    return this.orders.create(s, p, branchId, b, ctxOf(p, rid));
  }

  @Get('wash-orders/:orderId')
  @RequirePermission('carwash.read')
  @ApiParam({ name: 'orderId', format: 'uuid' })
  @ApiOperation({ operationId: 'getWashOrder' })
  @ApiOkResponse({ type: WashOrderDto })
  get(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('orderId', id404) id: string,
  ) {
    return this.orders.get(s, p, id);
  }

  @Post('wash-orders/:orderId/actions')
  @HttpCode(200)
  @RequirePermission('carwash.read')
  @WriteAccess('carwash.order.manage', 'carwash.order.work', 'carwash.order.qc', 'carwash.setup.manage')
  @ApiParam({ name: 'orderId', format: 'uuid' })
  @ApiOperation({ operationId: 'actOnWashOrder', summary: 'Move an order along its lifecycle' })
  @ApiBody({ type: WashActionDto })
  @ApiOkResponse({ type: WashOrderDto })
  act(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('orderId', id404) id: string,
    @Body(new ZodPipe(washActionSchema)) b: WashActionInput,
    @RequestId() rid?: string,
  ) {
    return this.orders.act(s, p, id, b, ctxOf(p, rid));
  }

  @Get('wash-orders/:orderId/billing')
  @RequirePermission('carwash.read')
  @ApiParam({ name: 'orderId', format: 'uuid' })
  @ApiOperation({ operationId: 'getWashBilling', summary: 'Price, discount, invoices and payments' })
  @ApiOkResponse({ type: WashBillingDto })
  billing(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('orderId', id404) id: string,
  ) {
    return this.money.get(s, p, id);
  }

  @Put('wash-orders/:orderId/discount')
  @RequirePermission('carwash.read')
  @WriteAccess('workshop.pricing.manage', 'billing.invoice.manage', 'carwash.order.manage')
  @ApiParam({ name: 'orderId', format: 'uuid' })
  @ApiOperation({ operationId: 'setWashDiscount' })
  @ApiBody({ type: WashDiscountDto })
  @ApiOkResponse({ type: WashBillingDto })
  discount(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('orderId', id404) id: string,
    @Body(new ZodPipe(washDiscountSchema)) b: WashDiscountInput,
    @RequestId() rid?: string,
  ) {
    return this.money.setDiscount(s, p, id, b, ctxOf(p, rid));
  }

  @Post('wash-orders/:orderId/discount/approval')
  @HttpCode(200)
  @RequirePermission('carwash.read')
  @WriteAccess('workshop.pricing.manage', 'billing.invoice.manage', 'carwash.order.manage')
  @ApiParam({ name: 'orderId', format: 'uuid' })
  @ApiOperation({ operationId: 'approveWashDiscount' })
  @ApiBody({ type: WashDiscountApprovalDto })
  @ApiOkResponse({ type: WashBillingDto })
  approveDiscount(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('orderId', id404) id: string,
    @Body(new ZodPipe(washDiscountApprovalSchema)) b: WashDiscountApprovalInput,
    @RequestId() rid?: string,
  ) {
    return this.money.approveDiscount(s, p, id, b, ctxOf(p, rid));
  }

  @Post('wash-orders/:orderId/invoices')
  @RequirePermission('carwash.read')
  @WriteAccess('workshop.pricing.manage', 'billing.invoice.manage', 'carwash.order.manage')
  @ApiParam({ name: 'orderId', format: 'uuid' })
  @ApiOperation({ operationId: 'createWashInvoice', summary: 'Invoice the wash and post it to the ledger' })
  @ApiBody({ type: WashInvoiceDto })
  @ApiCreatedResponse({ type: WashBillingDto })
  invoice(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('orderId', id404) id: string,
    @Body(new ZodPipe(washInvoiceSchema)) b: WashInvoiceInput,
    @RequestId() rid?: string,
  ) {
    return this.money.createInvoice(s, p, id, b, ctxOf(p, rid));
  }

  @Post('wash-invoices/:invoiceId/payments')
  @HttpCode(200)
  @RequirePermission('carwash.read')
  @WriteAccess('workshop.pricing.manage', 'billing.invoice.manage', 'carwash.order.manage')
  @ApiParam({ name: 'invoiceId', format: 'uuid' })
  @ApiOperation({ operationId: 'recordWashPayment' })
  @ApiBody({ type: RecordPaymentDto })
  @ApiOkResponse({ type: WashBillingDto })
  pay(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('invoiceId', id404) id: string,
    @Body(new ZodPipe(recordPaymentSchema)) b: RecordPaymentInput,
    @RequestId() rid?: string,
  ) {
    return this.money.pay(s, p, id, b, ctxOf(p, rid));
  }

  @Post('wash-invoices/:invoiceId/credit-note')
  @HttpCode(200)
  @RequirePermission('carwash.read')
  @WriteAccess('workshop.pricing.manage', 'billing.invoice.manage', 'carwash.order.manage')
  @ApiParam({ name: 'invoiceId', format: 'uuid' })
  @ApiOperation({ operationId: 'creditWashInvoice', summary: 'Cancel an unpaid wash invoice' })
  @ApiBody({ type: CreditNoteDto })
  @ApiOkResponse({ type: WashBillingDto })
  credit(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('invoiceId', id404) id: string,
    @Body(new ZodPipe(creditNoteSchema)) b: CreditNoteInput,
    @RequestId() rid?: string,
  ) {
    return this.money.creditNote(s, p, id, b, ctxOf(p, rid));
  }
}
