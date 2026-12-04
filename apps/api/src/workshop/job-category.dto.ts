import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateJobCategoryDto {
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) nameAr?: string | null;
}
export class UpdateJobCategoryDto extends CreateJobCategoryDto {
  @ApiProperty() version!: number;
  @ApiProperty() active!: boolean;
}
export class JobCategoryCountsDto {
  @ApiProperty({ description: 'Jobs not yet delivered or cancelled' }) openCount!: number;
  @ApiProperty() totalCount!: number;
}
export class JobCategoryDto extends JobCategoryCountsDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) nameAr!: string | null;
  @ApiProperty() active!: boolean;
  @ApiProperty() version!: number;
}
export class JobCategoryListDto {
  @ApiProperty({ type: [JobCategoryDto] }) categories!: JobCategoryDto[];
  @ApiProperty({ type: JobCategoryCountsDto, description: 'Jobs without a category' })
  uncategorised!: JobCategoryCountsDto;
  @ApiProperty() canManage!: boolean;
}
export class SetJobCategoryDto {
  @ApiProperty() version!: number;
  @ApiProperty({ nullable: true, type: String, description: 'null removes the category' })
  categoryId!: string | null;
}
