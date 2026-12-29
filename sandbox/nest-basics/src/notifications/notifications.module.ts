import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/prisma.module.js';

import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [NotificationsController],
  providers: [NotificationsService],
  // TicketsService uses it to create notifications
  exports: [NotificationsService],
})
export class NotificationsModule {}
