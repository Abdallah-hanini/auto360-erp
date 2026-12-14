import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import {
  createShareLinkSchema,
  inspectionPhotoMetaSchema,
  inspectionVersionSchema,
  PHOTO_LIMITS,
  saveInspectionSchema,
  type CreateShareLinkInput,
  type InspectionPhotoMetaInput,
  type InspectionVersionInput,
  type SaveInspectionInput,
} from '@erp/validation';
import {
  CurrentPrincipal,
  CurrentScope,
  Public,
  RequestId,
  RequirePermission,
  WriteAccess,
} from '../auth/decorators';
import type { CompanyScope, Principal } from '../auth/principal';
import { ZodPipe } from '../common/zod.pipe';
import {
  CreatedShareLinkDto,
  CreateShareLinkDto,
  InspectionReportDto,
  InspectionVersionDto,
  PublicInspectionReportDto,
  SaveInspectionDto,
} from './inspection.dto';
import { InspectionService } from './inspection.service';

const id404 = new ParseUUIDPipe({ errorHttpStatusCode: 404 });
const ctxOf = (p: Principal, requestId?: string) => ({ actorUserId: p.userId, requestId });
// Who may change a report; the service applies the exact rule (manager, or technician on the job).
const WRITERS = ['workshop.job.manage', 'workshop.job.work'] as const;

function sendJpeg(res: Response, bytes: Buffer, cache: string) {
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Content-Length', String(bytes.length));
  res.setHeader('Cache-Control', cache);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', 'inline');
  res.end(bytes);
}

/** Full vehicle inspection report on a job (WMS-030). */
@ApiTags('workshop')
@ApiBearerAuth()
@ApiParam({ name: 'companyId', format: 'uuid' })
@ApiParam({ name: 'jobId', format: 'uuid' })
@Controller({ path: 'companies/:companyId/jobs/:jobId/full-inspection' })
export class InspectionController {
  constructor(private readonly reports: InspectionService) {}

  @Get()
  @RequirePermission('workshop.job.read')
  @ApiOperation({ operationId: 'getInspectionReport', summary: 'The job’s full inspection report' })
  @ApiOkResponse({ type: InspectionReportDto })
  get(
    @CurrentScope() scope: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('jobId', id404) jobId: string,
  ): Promise<InspectionReportDto> {
    return this.reports.get(scope, p, jobId);
  }

  @Post()
  @RequirePermission('workshop.job.read')
  @WriteAccess(...WRITERS)
  @ApiOperation({
    operationId: 'startInspectionReport',
    summary: 'Start the full inspection report (open jobs; one per job)',
  })
  @ApiCreatedResponse({ type: InspectionReportDto })
  start(
    @CurrentScope() scope: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('jobId', id404) jobId: string,
    @RequestId() rid?: string,
  ): Promise<InspectionReportDto> {
    return this.reports.start(scope, p, jobId, ctxOf(p, rid));
  }

  @Put()
  @RequirePermission('workshop.job.read')
  @WriteAccess(...WRITERS)
  @ApiOperation({ operationId: 'saveInspectionReport', summary: 'Save the draft (replaces the results)' })
  @ApiBody({ type: SaveInspectionDto })
  @ApiOkResponse({ type: InspectionReportDto })
  save(
    @CurrentScope() scope: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('jobId', id404) jobId: string,
    @Body(new ZodPipe(saveInspectionSchema)) body: SaveInspectionInput,
    @RequestId() rid?: string,
  ): Promise<InspectionReportDto> {
    return this.reports.save(scope, p, jobId, body, ctxOf(p, rid));
  }

  @Post('complete')
  @HttpCode(200)
  @RequirePermission('workshop.job.read')
  @WriteAccess(...WRITERS)
  @ApiOperation({
    operationId: 'completeInspectionReport',
    summary: 'Complete the report (every point rated); it is then fixed',
  })
  @ApiBody({ type: InspectionVersionDto })
  @ApiOkResponse({ type: InspectionReportDto })
  complete(
    @CurrentScope() scope: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('jobId', id404) jobId: string,
    @Body(new ZodPipe(inspectionVersionSchema)) body: InspectionVersionInput,
    @RequestId() rid?: string,
  ): Promise<InspectionReportDto> {
    return this.reports.complete(scope, p, jobId, body, ctxOf(p, rid));
  }

  @Post('photos')
  @HttpCode(200)
  @RequirePermission('workshop.job.read')
  @WriteAccess(...WRITERS)
  @ApiOperation({
    operationId: 'addInspectionPhotos',
    summary: `Upload up to ${PHOTO_LIMITS.maxPerUpload} photos for a check point (re-encoded, metadata removed)`,
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['files', 'pointKey'],
      properties: {
        files: { type: 'array', items: { type: 'string', format: 'binary' } },
        pointKey: { type: 'string' },
        caption: { type: 'string' },
      },
    },
  })
  @ApiOkResponse({ type: InspectionReportDto })
  @UseInterceptors(
    FilesInterceptor('files', PHOTO_LIMITS.maxPerUpload, {
      limits: { fileSize: PHOTO_LIMITS.maxBytes, files: PHOTO_LIMITS.maxPerUpload, fields: 5 },
    }),
  )
  addPhotos(
    @CurrentScope() scope: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('jobId', id404) jobId: string,
    @UploadedFiles() files: { buffer: Buffer }[] | undefined,
    @Body(new ZodPipe(inspectionPhotoMetaSchema)) body: InspectionPhotoMetaInput,
    @RequestId() rid?: string,
  ): Promise<InspectionReportDto> {
    return this.reports.addPhotos(scope, p, jobId, files ?? [], body, ctxOf(p, rid));
  }

  @Get('photos/:photoId')
  @RequirePermission('workshop.job.read')
  @ApiParam({ name: 'photoId', format: 'uuid' })
  @ApiQuery({ name: 'size', required: false, enum: ['thumb'] })
  @ApiOperation({
    operationId: 'getInspectionPhoto',
    summary: 'A report photo (JPEG); size=thumb for 320 px',
  })
  @ApiProduces('image/jpeg')
  @ApiOkResponse({ description: 'JPEG image', schema: { type: 'string', format: 'binary' } })
  async photo(
    @CurrentScope() scope: CompanyScope,
    @Param('jobId', id404) jobId: string,
    @Param('photoId', id404) photoId: string,
    @Query('size') size: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const bytes = await this.reports.photo(scope, jobId, photoId, size === 'thumb' ? 'thumb' : 'full');
    sendJpeg(res, bytes, 'private, max-age=86400, immutable');
  }

  @Delete('photos/:photoId')
  @RequirePermission('workshop.job.read')
  @WriteAccess(...WRITERS)
  @ApiParam({ name: 'photoId', format: 'uuid' })
  @ApiOperation({ operationId: 'removeInspectionPhoto', summary: 'Remove a photo (draft only)' })
  @ApiOkResponse({ type: InspectionReportDto })
  removePhoto(
    @CurrentScope() scope: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('jobId', id404) jobId: string,
    @Param('photoId', id404) photoId: string,
    @RequestId() rid?: string,
  ): Promise<InspectionReportDto> {
    return this.reports.removePhoto(scope, p, jobId, photoId, ctxOf(p, rid));
  }

  @Post('shares')
  @RequirePermission('workshop.job.read')
  @WriteAccess('workshop.job.manage')
  @ApiOperation({
    operationId: 'createInspectionShareLink',
    summary: 'Create a private read-only link to the completed report (token shown once; managers)',
  })
  @ApiBody({ type: CreateShareLinkDto })
  @ApiCreatedResponse({ type: CreatedShareLinkDto })
  createShare(
    @CurrentScope() scope: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('jobId', id404) jobId: string,
    @Body(new ZodPipe(createShareLinkSchema)) body: CreateShareLinkInput,
    @RequestId() rid?: string,
  ): Promise<CreatedShareLinkDto> {
    return this.reports.createShare(scope, p, jobId, body, ctxOf(p, rid));
  }

  @Post('shares/:shareId/revoke')
  @HttpCode(200)
  @RequirePermission('workshop.job.read')
  @WriteAccess('workshop.job.manage')
  @ApiParam({ name: 'shareId', format: 'uuid' })
  @ApiOperation({ operationId: 'revokeInspectionShareLink', summary: 'Switch a share link off (managers)' })
  @ApiOkResponse({ type: InspectionReportDto })
  revokeShare(
    @CurrentScope() scope: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('jobId', id404) jobId: string,
    @Param('shareId', id404) shareId: string,
    @RequestId() rid?: string,
  ): Promise<InspectionReportDto> {
    return this.reports.revokeShare(scope, p, jobId, shareId, ctxOf(p, rid));
  }
}

/**
 * The customer's copy of a completed report, opened from a private link: no sign-in, read only.
 * The token is 256 random bits (only its hash is stored); unknown, expired and switched-off links
 * all answer 404. The general rate limit applies.
 */
@ApiTags('public')
@Public()
@ApiParam({ name: 'token', description: '43-character link token' })
@Controller({ path: 'public/inspection-reports/:token' })
export class PublicInspectionController {
  constructor(private readonly reports: InspectionService) {}

  @Get()
  @ApiOperation({ operationId: 'getSharedInspectionReport', summary: 'A shared inspection report' })
  @ApiOkResponse({ type: PublicInspectionReportDto })
  get(
    @Param('token') token: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PublicInspectionReportDto> {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return this.reports.publicReport(token);
  }

  @Get('photos/:photoId')
  @ApiParam({ name: 'photoId', format: 'uuid' })
  @ApiQuery({ name: 'size', required: false, enum: ['thumb'] })
  @ApiOperation({ operationId: 'getSharedInspectionPhoto', summary: 'A photo of a shared report (JPEG)' })
  @ApiProduces('image/jpeg')
  @ApiOkResponse({ description: 'JPEG image', schema: { type: 'string', format: 'binary' } })
  async photo(
    @Param('token') token: string,
    @Param('photoId', id404) photoId: string,
    @Query('size') size: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const bytes = await this.reports.publicPhoto(token, photoId, size === 'thumb' ? 'thumb' : 'full');
    res.setHeader('X-Robots-Tag', 'noindex');
    // Not cached: the link can be switched off at any time.
    sendJpeg(res, bytes, 'private, no-store');
  }
}
