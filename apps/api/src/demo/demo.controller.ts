import { Body, Controller, Get, Header, HttpCode, Post } from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { demoLoginSchema, type DemoLoginInput } from '@erp/validation';
import { Public, RequestId } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { DemoLoginBodyDto, DemoSessionDto, DemoUsersDto } from './demo.dto';
import { DemoService } from './demo.service';

/**
 * Demo mode (ENABLE_DEMO_MODE=true; 404 otherwise). Public because it is used from the sign-in
 * screen; only the accounts listed in DEMO_USER_EMAILS can be seen or entered.
 */
@ApiTags('demo')
@Public()
@Controller({ path: 'auth/demo' })
export class DemoController {
  constructor(private readonly demo: DemoService) {}

  @Get('users')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'listDemoUsers', summary: 'Demo mode: accounts that can be entered' })
  @ApiOkResponse({ type: DemoUsersDto })
  users() {
    return this.demo.list();
  }

  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'demoSignIn', summary: 'Demo mode: a read-only session for a listed account' })
  @ApiBody({ type: DemoLoginBodyDto })
  @ApiOkResponse({ type: DemoSessionDto })
  login(@Body(new ZodPipe(demoLoginSchema)) b: DemoLoginInput, @RequestId() rid?: string) {
    return this.demo.signIn(b.userId, rid);
  }
}
