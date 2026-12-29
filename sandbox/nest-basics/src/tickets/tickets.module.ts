import { Module } from '@nestjs/common';

import { SharedJwtModule } from '../auth/jwt.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';

import { TicketsController } from './tickets.controller.js';
import { AttachmentsController } from './attachments.controller.js';
import { TicketsService } from './tickets.service.js';
import { TicketsGateway } from './tickets.gateway.js';
import { AutoCloseJob } from './auto-close.job.js';
import { JobsController } from './jobs.controller.js';

@Module({
  imports: [
    PrismaModule,
    SharedJwtModule,
    NotificationsModule,
  ],
  // JobsController: GET /jobs/auto-close (the auto-close monitor page)
  controllers: [TicketsController, AttachmentsController, JobsController],
  // TicketsGateway: Socket.io real-time "ticket-updated" events
  // AutoCloseJob: every 15 min, closes tickets waiting on the User or Admin
  // for more than 7 days
  providers: [TicketsService, TicketsGateway, AutoCloseJob],
})
export class TicketsModule {}