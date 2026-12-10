import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  createJobCategorySchema,
  updateJobCategorySchema,
  type CreateJobCategoryInput,
  type UpdateJobCategoryInput,
} from '@erp/validation';
import {
  CurrentPrincipal,
  CurrentScope,
  RequestId,
  RequirePermission,
  WriteAccess,
} from '../auth/decorators';
import type { CompanyScope, Principal } from '../auth/principal';
import { ZodPipe } from '../common/zod.pipe';
import { CreateJobCategoryDto, JobCategoryListDto, UpdateJobCategoryDto } from './job-category.dto';
import { JobCategoryService } from './job-category.service';

const id404 = new ParseUUIDPipe({ errorHttpStatusCode: 404 });
const ctxOf = (p: Principal, requestId?: string) => ({ actorUserId: p.userId, requestId });

@ApiTags('workshop')
@ApiBearerAuth()
@ApiParam({ name: 'companyId', format: 'uuid' })
@Controller({ path: 'companies/:companyId/job-categories' })
export class JobCategoryController {
  constructor(private readonly categories: JobCategoryService) {}

  @Get()
  @RequirePermission('workshop.job.read')
  @ApiOperation({ operationId: 'listJobCategories' })
  @ApiOkResponse({ type: JobCategoryListDto })
  list(@CurrentScope() s: CompanyScope, @CurrentPrincipal() p: Principal) {
    return this.categories.list(s, p);
  }

  @Post()
  @RequirePermission('workshop.job.read')
  @WriteAccess('workshop.job.manage')
  @ApiOperation({ operationId: 'createJobCategory' })
  @ApiBody({ type: CreateJobCategoryDto })
  @ApiCreatedResponse({ type: JobCategoryListDto })
  create(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Body(new ZodPipe(createJobCategorySchema)) b: CreateJobCategoryInput,
    @RequestId() rid?: string,
  ) {
    return this.categories.create(s, p, b, ctxOf(p, rid));
  }

  @Patch(':categoryId')
  @RequirePermission('workshop.job.read')
  @WriteAccess('workshop.job.manage')
  @ApiParam({ name: 'categoryId', format: 'uuid' })
  @ApiOperation({ operationId: 'updateJobCategory' })
  @ApiBody({ type: UpdateJobCategoryDto })
  @ApiOkResponse({ type: JobCategoryListDto })
  update(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('categoryId', id404) id: string,
    @Body(new ZodPipe(updateJobCategorySchema)) b: UpdateJobCategoryInput,
    @RequestId() rid?: string,
  ) {
    return this.categories.update(s, p, id, b, ctxOf(p, rid));
  }
}
