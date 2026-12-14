import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const RATINGS = ['very_good', 'good', 'bad', 'not_available'];
const GRADES = ['A+', 'A', 'B+', 'B', 'C', 'D', 'F'];

export class RatingCountsDto {
  @ApiProperty() very_good!: number;
  @ApiProperty() good!: number;
  @ApiProperty() bad!: number;
  @ApiProperty() not_available!: number;
}
export class RatingPercentagesDto {
  @ApiProperty() very_good!: number;
  @ApiProperty() good!: number;
  @ApiProperty() bad!: number;
}
export class RatingSummaryDto {
  @ApiProperty({ description: 'Rated points including not available' }) total!: number;
  @ApiProperty({ type: RatingCountsDto }) counts!: RatingCountsDto;
  @ApiProperty({ type: RatingPercentagesDto, description: 'Share of rated points (not available excluded)' })
  percentages!: RatingPercentagesDto;
  @ApiPropertyOptional({ nullable: true, type: Number, description: '0–100; null when nothing is rated' })
  score!: number | null;
  @ApiPropertyOptional({ nullable: true, type: String, enum: GRADES }) grade!: string | null;
}

export class InspectionFindingDto {
  @ApiProperty() key!: string;
  @ApiProperty() en!: string;
  @ApiProperty() ar!: string;
}

export class InspectionPhotoDto {
  @ApiProperty() id!: string;
  @ApiProperty() pointKey!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) caption!: string | null;
  @ApiProperty() width!: number;
  @ApiProperty() height!: number;
}

export class InspectionPointDto {
  @ApiProperty() key!: string;
  @ApiProperty() en!: string;
  @ApiProperty() ar!: string;
  @ApiProperty({ enum: ['check', 'panel', 'percent'] }) kind!: string;
  @ApiPropertyOptional({ nullable: true, type: String, enum: RATINGS }) rating!: string | null;
  @ApiProperty({ type: [InspectionFindingDto], description: 'Ticked findings' })
  findings!: InspectionFindingDto[];
  @ApiProperty({ type: [InspectionFindingDto], description: 'Every finding this point offers' })
  options!: InspectionFindingDto[];
  @ApiPropertyOptional({ nullable: true, type: String }) note!: string | null;
  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    description: 'Paint thickness µm (panels) or percentage (percent points)',
  })
  reading!: number | null;
  @ApiProperty({ type: [InspectionPhotoDto] }) photos!: InspectionPhotoDto[];
}

export class InspectionSectionDto {
  @ApiProperty() key!: string;
  @ApiProperty() en!: string;
  @ApiProperty() ar!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) note!: string | null;
  @ApiProperty({ type: RatingSummaryDto }) summary!: RatingSummaryDto;
  @ApiProperty({ type: [InspectionPointDto] }) points!: InspectionPointDto[];
}

export class InspectionNotesDto {
  @ApiPropertyOptional({ nullable: true, type: String }) important!: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) wear!: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) other!: string | null;
}

export class InspectionVehicleDto {
  @ApiProperty() plate!: string;
  @ApiProperty() make!: string;
  @ApiProperty() model!: string;
  @ApiPropertyOptional({ nullable: true, type: Number }) year!: number | null;
  @ApiPropertyOptional({ nullable: true, type: String }) color!: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) vin!: string | null;
}

export class InspectionShareDto {
  @ApiProperty() id!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty() createdByName!: string;
  @ApiProperty({ format: 'date-time' }) expiresAt!: string;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' }) revokedAt!: string | null;
  @ApiProperty() viewCount!: number;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' }) lastViewedAt!: string | null;
  @ApiProperty({ description: 'Not revoked and not expired' }) active!: boolean;
}

/** What both the staff view and the customer's shared page show. */
export class InspectionReportBaseDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['draft', 'completed'] }) status!: string;
  @ApiProperty({ description: 'Job card number the report belongs to' }) jobNumber!: string;
  @ApiProperty() companyName!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) companyNameAr!: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) companyPhone!: string | null;
  @ApiProperty() branchName!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) branchNameAr!: string | null;
  @ApiProperty({ type: InspectionVehicleDto }) vehicle!: InspectionVehicleDto;
  @ApiPropertyOptional({ nullable: true, type: Number }) odometer!: number | null;
  @ApiProperty({ type: InspectionNotesDto }) notes!: InspectionNotesDto;
  @ApiProperty({ type: RatingSummaryDto }) summary!: RatingSummaryDto;
  @ApiProperty({ type: [InspectionSectionDto] }) sections!: InspectionSectionDto[];
  @ApiProperty() inspectorName!: string;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' }) completedAt!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

/** Staff view: adds the customer, edit rights, what is still missing, and the share links. */
export class InspectionReportDto extends InspectionReportBaseDto {
  @ApiProperty() jobId!: string;
  @ApiProperty() version!: number;
  @ApiProperty() customerName!: string;
  @ApiProperty({ description: 'The caller may record results, photos and complete it' }) canEdit!: boolean;
  @ApiProperty({ description: 'The caller may create and revoke share links' }) canShare!: boolean;
  @ApiProperty({ type: [String], description: 'Point keys without a rating yet' }) missing!: string[];
  @ApiProperty({ type: [InspectionShareDto] }) shares!: InspectionShareDto[];
}

/** The customer's read-only page (no customer details, no staff data). */
export class PublicInspectionReportDto extends InspectionReportBaseDto {
  @ApiProperty({ format: 'date-time' }) linkExpiresAt!: string;
}

export class SaveInspectionPointDto {
  @ApiProperty() key!: string;
  @ApiPropertyOptional({ nullable: true, type: String, enum: RATINGS }) rating!: string | null;
  @ApiPropertyOptional({ type: [String] }) findings?: string[];
  @ApiPropertyOptional({ nullable: true, type: String }) note?: string | null;
  @ApiPropertyOptional({ nullable: true, type: Number }) reading?: number | null;
}
export class SaveInspectionSectionNoteDto {
  @ApiProperty() section!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) note?: string | null;
}
export class SaveInspectionDto {
  @ApiProperty() version!: number;
  @ApiPropertyOptional({ nullable: true, type: Number }) odometer?: number | null;
  @ApiPropertyOptional({ type: InspectionNotesDto }) notes?: InspectionNotesDto;
  @ApiPropertyOptional({ type: [SaveInspectionSectionNoteDto] })
  sectionNotes?: SaveInspectionSectionNoteDto[];
  @ApiProperty({
    type: [SaveInspectionPointDto],
    description: 'Replaces the stored results; points left out are cleared',
  })
  points!: SaveInspectionPointDto[];
}
export class InspectionVersionDto {
  @ApiProperty() version!: number;
}
export class CreateShareLinkDto {
  @ApiPropertyOptional({ description: '1–180 days, default 30' }) expiresInDays?: number;
}
export class CreatedShareLinkDto {
  @ApiProperty({ description: 'Shown once; only its hash is stored' }) token!: string;
  @ApiProperty({ type: InspectionShareDto }) share!: InspectionShareDto;
}
