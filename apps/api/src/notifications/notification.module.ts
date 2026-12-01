import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { InlineOutboxInterceptor } from '../platform/inline-outbox.interceptor';
import { OutboxDispatcher } from '../platform/outbox-dispatcher';
import { NotificationController } from './notification.controller';
import { NotificationService } from './notification.service';

@Module({
  controllers: [NotificationController],
  providers: [
    NotificationService,
    OutboxDispatcher,
    InlineOutboxInterceptor,
    { provide: APP_INTERCEPTOR, useExisting: InlineOutboxInterceptor },
  ],
  exports: [OutboxDispatcher, InlineOutboxInterceptor],
})
export class NotificationModule {}
