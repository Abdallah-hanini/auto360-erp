import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class LoginBodyDto {
  @ApiProperty() username!: string;
  @ApiProperty({ format: 'password' }) password!: string;
}
export class NewPasswordBodyDto {
  @ApiProperty() challenge!: string;
  @ApiProperty({ format: 'password', minLength: 12 }) newPassword!: string;
}
export class ChallengeBodyDto {
  @ApiProperty() challenge!: string;
}
export class CodeBodyDto {
  @ApiProperty() challenge!: string;
  @ApiProperty({ example: '123456' }) code!: string;
}
export class RefreshBodyDto {
  @ApiProperty() refreshToken!: string;
}
export class SetupBodyDto {
  @ApiProperty({ description: 'AUTH_SETUP_TOKEN of the server' }) token!: string;
  @ApiProperty() username!: string;
  @ApiProperty() email!: string;
  @ApiProperty() firstName!: string;
  @ApiProperty() lastName!: string;
}

export class SessionTokensDto {
  @ApiProperty() accessToken!: string;
  @ApiProperty({ description: 'Seconds' }) expiresIn!: number;
  @ApiProperty() refreshToken!: string;
  @ApiProperty({ description: 'Seconds until the sign-in itself ends' }) refreshExpiresIn!: number;
}

export class SignInStepDto {
  @ApiProperty({ enum: ['change_password', 'enrol_totp', 'totp', 'done'] })
  status!: 'change_password' | 'enrol_totp' | 'totp' | 'done';
  @ApiPropertyOptional({ description: 'Send with the next step (all but done)' }) challenge?: string;
  @ApiPropertyOptional({ type: SessionTokensDto }) tokens?: SessionTokensDto;
  @ApiPropertyOptional({ enum: ['en', 'ar'] }) locale?: 'en' | 'ar';
}

export class TotpSetupDto {
  @ApiProperty({ description: 'Base32 secret for manual entry' }) secret!: string;
  @ApiProperty({ description: 'otpauth:// URL for a QR code' }) otpauthUrl!: string;
  @ApiProperty() challenge!: string;
}

export class SetupResultDto {
  @ApiProperty() username!: string;
  @ApiProperty({ description: 'Shown once; the owner must change it at first sign-in' })
  temporaryPassword!: string;
}
