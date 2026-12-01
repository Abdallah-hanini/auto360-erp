import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBody, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  codeSchema,
  loginSchema,
  newPasswordSchema,
  refreshSchema,
  setupSchema,
  type CodeInput,
  type LoginInput,
  type NewPasswordInput,
  type RefreshInput,
  type SetupInput,
} from '@erp/validation';
import { z } from 'zod';
import { Public, RequestId } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import {
  ChallengeBodyDto,
  CodeBodyDto,
  LoginBodyDto,
  NewPasswordBodyDto,
  RefreshBodyDto,
  SetupBodyDto,
  SetupResultDto,
  SignInStepDto,
  TotpSetupDto,
} from './sign-in.dto';
import { SignInService } from './sign-in.service';

const challengeSchema = z.object({ challenge: z.string().min(20).max(2000) });

/**
 * Built-in sign-in (AUTH_MODE=builtin; 404 otherwise). Called by the web app's server, never with
 * a bearer token. Each answer is the next step, or tokens when signing in is complete.
 */
@ApiTags('sign-in')
@Public()
@Controller({ path: 'auth' })
export class SignInController {
  constructor(private readonly signIn: SignInService) {}

  @Post('login')
  @HttpCode(200)
  @ApiOperation({ operationId: 'signInPassword', summary: 'Sign in: username and password' })
  @ApiBody({ type: LoginBodyDto })
  @ApiOkResponse({ type: SignInStepDto })
  login(@Body(new ZodPipe(loginSchema)) b: LoginInput) {
    return this.signIn.login(b);
  }

  @Post('password')
  @HttpCode(200)
  @ApiOperation({ operationId: 'signInNewPassword', summary: 'Sign in: replace the temporary password' })
  @ApiBody({ type: NewPasswordBodyDto })
  @ApiOkResponse({ type: SignInStepDto })
  password(@Body(new ZodPipe(newPasswordSchema)) b: NewPasswordInput) {
    return this.signIn.changePassword(b);
  }

  @Post('totp/setup')
  @HttpCode(200)
  @ApiOperation({ operationId: 'signInTotpSetup', summary: 'Sign in: a new authenticator key to add' })
  @ApiBody({ type: ChallengeBodyDto })
  @ApiOkResponse({ type: TotpSetupDto })
  totpSetup(@Body(new ZodPipe(challengeSchema)) b: { challenge: string }) {
    return this.signIn.startTotpEnrolment(b.challenge);
  }

  @Post('totp')
  @HttpCode(200)
  @ApiOperation({ operationId: 'signInTotp', summary: 'Sign in: the 6-digit authenticator code' })
  @ApiBody({ type: CodeBodyDto })
  @ApiOkResponse({ type: SignInStepDto })
  totp(@Body(new ZodPipe(codeSchema)) b: CodeInput) {
    return this.signIn.verifyCode(b);
  }

  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ operationId: 'signInRefresh', summary: 'New tokens for a refresh token (rotated)' })
  @ApiBody({ type: RefreshBodyDto })
  @ApiOkResponse({ type: SignInStepDto })
  refresh(@Body(new ZodPipe(refreshSchema)) b: RefreshInput) {
    return this.signIn.refresh(b.refreshToken);
  }

  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ operationId: 'signOut', summary: 'End this sign-in' })
  @ApiBody({ type: RefreshBodyDto })
  @ApiNoContentResponse()
  async logout(@Body(new ZodPipe(refreshSchema)) b: RefreshInput) {
    await this.signIn.logout(b.refreshToken);
  }

  @Post('setup')
  @HttpCode(201)
  @ApiOperation({
    operationId: 'setupFirstOwner',
    summary: 'Create the first platform administrator (setup token; only while none exists)',
  })
  @ApiBody({ type: SetupBodyDto })
  @ApiOkResponse({ type: SetupResultDto })
  setup(@Body(new ZodPipe(setupSchema)) b: SetupInput, @RequestId() rid?: string) {
    return this.signIn.setup(b, { actorUserId: null, requestId: rid });
  }
}
