import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class DemoRoleDto {
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) nameAr!: string | null;
  @ApiProperty() companyName!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) companyNameAr!: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, description: 'null = all branches' }) branchName!:
    | string
    | null;
  @ApiPropertyOptional({ nullable: true, type: String }) branchNameAr!: string | null;
}

export class DemoUserDto {
  @ApiProperty() id!: string;
  @ApiProperty() displayName!: string;
  @ApiProperty() isPlatformAdmin!: boolean;
  @ApiProperty({ type: [DemoRoleDto] }) roles!: DemoRoleDto[];
  @ApiProperty({ type: [String], description: 'Permission groups the roles give access to' })
  areas!: string[];
}

export class DemoUsersDto {
  @ApiProperty({ type: [DemoUserDto] }) users!: DemoUserDto[];
}

export class DemoLoginBodyDto {
  @ApiProperty({ format: 'uuid' }) userId!: string;
}

export class DemoSessionDto {
  @ApiProperty() accessToken!: string;
  @ApiProperty({ description: 'Seconds; demo sessions are not renewed' }) expiresIn!: number;
  @ApiProperty({ description: 'The user id' }) subject!: string;
  @ApiProperty({ type: [String], description: 'Companies the user holds a role in' }) companyIds!: string[];
  @ApiProperty({ enum: ['en', 'ar'] }) locale!: 'en' | 'ar';
}
