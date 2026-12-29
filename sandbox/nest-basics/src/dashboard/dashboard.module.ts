import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/prisma.module.js';

import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';

// RedisService comes from the global RedisModule (registered in AppModule)
@Module({
  imports: [PrismaModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
