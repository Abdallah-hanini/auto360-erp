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
  createPartCategorySchema,
  updatePartCategorySchema,
  type CreatePartCategoryInput,
  type UpdatePartCategoryInput,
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
import { CategoryService } from './category.service';
import { CreatePartCategoryDto, PartCategoryListDto, UpdatePartCategoryDto } from './inventory.dto';

const id404 = new ParseUUIDPipe({ errorHttpStatusCode: 404 });
const ctxOf = (p: Principal, requestId?: string) => ({ actorUserId: p.userId, requestId });

@ApiTags('inventory')
@ApiBearerAuth()
@ApiParam({ name: 'companyId', format: 'uuid' })
@Controller({ path: 'companies/:companyId/part-categories' })
export class CategoryController {
  constructor(private readonly categories: CategoryService) {}

  @Get()
  @RequirePermission('inventory.read')
  @ApiOperation({ operationId: 'listPartCategories' })
  @ApiOkResponse({ type: PartCategoryListDto })
  list(@CurrentScope() s: CompanyScope, @CurrentPrincipal() p: Principal) {
    return this.categories.list(s, p);
  }

  @Post()
  @RequirePermission('inventory.read')
  @WriteAccess('inventory.manage')
  @ApiOperation({ operationId: 'createPartCategory' })
  @ApiBody({ type: CreatePartCategoryDto })
  @ApiCreatedResponse({ type: PartCategoryListDto })
  create(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Body(new ZodPipe(createPartCategorySchema)) b: CreatePartCategoryInput,
    @RequestId() rid?: string,
  ) {
    return this.categories.create(s, p, b, ctxOf(p, rid));
  }

  @Patch(':categoryId')
  @RequirePermission('inventory.read')
  @WriteAccess('inventory.manage')
  @ApiParam({ name: 'categoryId', format: 'uuid' })
  @ApiOperation({ operationId: 'updatePartCategory' })
  @ApiBody({ type: UpdatePartCategoryDto })
  @ApiOkResponse({ type: PartCategoryListDto })
  update(
    @CurrentScope() s: CompanyScope,
    @CurrentPrincipal() p: Principal,
    @Param('categoryId', id404) id: string,
    @Body(new ZodPipe(updatePartCategorySchema)) b: UpdatePartCategoryInput,
    @RequestId() rid?: string,
  ) {
    return this.categories.update(s, p, id, b, ctxOf(p, rid));
  }
}
