import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PartListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() sku!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) nameAr!: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) brand!: string | null;
  @ApiProperty({ enum: ['each', 'litre', 'kg', 'metre', 'set'] }) unit!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) categoryId!: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) categoryName!: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) categoryNameAr!: string | null;
  @ApiProperty() active!: boolean;
  @ApiProperty({
    example: '12.000',
    description: 'On hand in the branches the caller sees (or the chosen branch)',
  })
  onHand!: string;
  @ApiProperty({ example: '150.00' }) value!: string;
  @ApiPropertyOptional({ nullable: true, type: String, example: '12.5000' }) averageCost!: string | null;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: '45.00',
    description: 'Selling price per unit',
  })
  salePrice!: string | null;
  @ApiPropertyOptional({
    description: 'In the list: at or below a reorder point at a branch looked at (the low-stock rule)',
  })
  needsReorder?: boolean;
}

export class BranchStockDto {
  @ApiProperty() branchId!: string;
  @ApiProperty() branchCode!: string;
  @ApiProperty() onHand!: string;
  @ApiProperty({ description: 'Reserved for jobs' }) reserved!: string;
  @ApiProperty() value!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) averageCost!: string | null;
  @ApiProperty({ description: 'The caller may receive stock here' }) canReceive!: boolean;
  @ApiProperty({ description: 'The caller may adjust stock here' }) canAdjust!: boolean;
  @ApiPropertyOptional({ nullable: true, type: String, description: 'Reorder point (R3a)' })
  minQuantity!: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) reorderQuantity!: string | null;
  @ApiPropertyOptional({ nullable: true, type: Number, description: 'Version of the reorder point' })
  reorderVersion!: number | null;
  @ApiProperty({ description: 'The caller may set the reorder point here (inventory.manage)' })
  canSetReorder!: boolean;
}

export class StockMovementDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'SM-2026-000001' }) number!: string;
  @ApiProperty() branchCode!: string;
  @ApiProperty({
    enum: [
      'receipt',
      'adjustment_in',
      'adjustment_out',
      'issue',
      'return',
      'transfer_out',
      'transfer_in',
      'transfer_back',
    ],
  })
  kind!: string;
  @ApiProperty() quantity!: string;
  @ApiProperty() unitCost!: string;
  @ApiProperty() value!: string;
  @ApiProperty() onHandAfter!: string;
  @ApiProperty() valueAfter!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) reference!: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) reason!: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, description: 'Receipt: the supplier' })
  supplierName!: string | null;
  @ApiProperty() journalNumber!: string;
  @ApiProperty() createdByName!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

export class SupplierChoiceDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}

export class PartDto extends PartListItemDto {
  @ApiProperty({ type: [SupplierChoiceDto], description: 'Active suppliers for the receive form' })
  suppliers!: SupplierChoiceDto[];
  @ApiProperty() version!: number;
  @ApiProperty({ type: [BranchStockDto] }) branches!: BranchStockDto[];
  @ApiProperty({ type: [StockMovementDto], description: 'Newest first (up to 100)' })
  movements!: StockMovementDto[];
  @ApiProperty({ description: 'The caller may edit the catalogue entry' }) canEdit!: boolean;
  @ApiProperty({ description: 'The caller may set the selling price (owner)' }) canSetPrice!: boolean;
}

export class PartCategoryCountDto {
  @ApiPropertyOptional({ nullable: true, type: String, description: 'Null: parts without a category' })
  categoryId!: string | null;
  @ApiProperty() count!: number;
}
export class PartBrandCountDto {
  @ApiProperty() brand!: string;
  @ApiProperty() count!: number;
}
export class PartStockCountsDto {
  @ApiProperty() all!: number;
  @ApiProperty() in!: number;
  @ApiProperty() none!: number;
  @ApiProperty() reorder!: number;
}
export class PartFacetsDto {
  @ApiProperty({ type: [PartCategoryCountDto] }) categories!: PartCategoryCountDto[];
  @ApiProperty({ type: [PartBrandCountDto] }) brands!: PartBrandCountDto[];
  @ApiProperty({ type: PartStockCountsDto }) stock!: PartStockCountsDto;
}
export class PartBranchDto {
  @ApiProperty() id!: string;
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) nameAr!: string | null;
}

export class PartListDto {
  @ApiProperty({ type: [PartListItemDto] }) parts!: PartListItemDto[];
  @ApiProperty({ description: 'Parts matching the filters; the list holds at most 500' }) total!: number;
  @ApiProperty({ type: PartFacetsDto, description: 'Each count applies every other filter' })
  facets!: PartFacetsDto;
  @ApiProperty({ type: [PartBranchDto], description: 'The branches the caller sees' })
  branches!: PartBranchDto[];
  @ApiProperty({ description: 'The caller may add parts' }) canCreate!: boolean;
}

export class ValuationRowDto {
  @ApiProperty() partId!: string;
  @ApiProperty() sku!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) nameAr!: string | null;
  @ApiProperty() unit!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) categoryId!: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) categoryName!: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) categoryNameAr!: string | null;
  @ApiProperty() onHand!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) averageCost!: string | null;
  @ApiProperty() value!: string;
}
export class ValuationCategoryDto {
  @ApiPropertyOptional({ nullable: true, type: String }) categoryId!: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) name!: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) nameAr!: string | null;
  @ApiProperty({ description: 'Parts with stock' }) parts!: number;
  @ApiProperty() value!: string;
  @ApiProperty({ example: '12.5', description: 'Per cent of the total value' }) sharePct!: string;
}
export class ValuationDto {
  @ApiPropertyOptional({ nullable: true, type: String }) branchId!: string | null;
  @ApiProperty({ format: 'date-time' }) asOf!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ type: [ValuationRowDto] }) rows!: ValuationRowDto[];
  @ApiProperty({ type: [ValuationCategoryDto], description: 'Value by category, largest first' })
  categories!: ValuationCategoryDto[];
  @ApiProperty({ description: 'Σ stock value' }) totalValue!: string;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'Inventory account balance in the ledger (same branches)',
  })
  ledgerBalance!: string | null;
  @ApiProperty({ description: 'Stock value equals the inventory account balance' }) reconciled!: boolean;
}

// Request bodies.
export class CreatePartDto {
  @ApiProperty() sku!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) nameAr?: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) brand?: string | null;
  @ApiProperty({ enum: ['each', 'litre', 'kg', 'metre', 'set'] }) unit!: string;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' }) categoryId?: string | null;
}
export class UpdatePartDto {
  @ApiProperty() version!: number;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) nameAr?: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) brand?: string | null;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    format: 'uuid',
    description: 'Left out: unchanged. Null: no category.',
  })
  categoryId?: string | null;
  @ApiProperty() active!: boolean;
}
export class ReceiveStockDto {
  @ApiProperty() branchId!: string;
  @ApiPropertyOptional({ nullable: true, type: String, description: 'The supplier who delivered' })
  supplierId?: string | null;
  @ApiProperty({ example: '10' }) quantity!: string;
  @ApiProperty({ example: '12.50' }) unitCost!: string;
  @ApiProperty({ description: 'Supplier delivery note or invoice number' }) reference!: string;
  @ApiProperty() idempotencyKey!: string;
}
export class AdjustStockDto {
  @ApiProperty() branchId!: string;
  @ApiProperty({ enum: ['in', 'out'] }) direction!: string;
  @ApiProperty() quantity!: string;
  @ApiPropertyOptional({ nullable: true, type: String, description: 'Required for found stock (in)' })
  unitCost?: string | null;
  @ApiProperty() reason!: string;
  @ApiProperty() idempotencyKey!: string;
}
export class PartPriceDto {
  @ApiProperty() version!: number;
  @ApiPropertyOptional({ nullable: true, type: String, example: '45.00' }) salePrice!: string | null;
}

export class CategoryStockDto {
  @ApiProperty({ description: 'Catalogue entries' }) partCount!: number;
  @ApiProperty({ description: 'Parts with stock in the caller’s branches' }) inStockCount!: number;
  @ApiProperty({ example: '150.00', description: 'Stock value in the caller’s branches' })
  stockValue!: string;
  @ApiProperty({ example: '12.5', description: 'Per cent of the total stock value' }) sharePct!: string;
}
export class PartCategoryDto extends CategoryStockDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) nameAr!: string | null;
  @ApiProperty() active!: boolean;
  @ApiProperty() version!: number;
}
export class PartCategoryListDto {
  @ApiProperty({ type: [PartCategoryDto] }) categories!: PartCategoryDto[];
  @ApiProperty({ type: CategoryStockDto, description: 'Parts without a category' })
  uncategorised!: CategoryStockDto;
  @ApiProperty({ description: 'Stock value of all parts in the caller’s branches' }) totalValue!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ description: 'The caller may add and change categories' }) canManage!: boolean;
}
export class CreatePartCategoryDto {
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) nameAr?: string | null;
}
export class UpdatePartCategoryDto extends CreatePartCategoryDto {
  @ApiProperty() version!: number;
  @ApiProperty() active!: boolean;
}
