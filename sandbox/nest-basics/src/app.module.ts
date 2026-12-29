import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';

import { JwtAuthGuard } from './auth/guards/jwt-auth.guard.js';
import { RolesGuard } from './common/guards/roles.guard.js';

import { PrismaModule } from './prisma/prisma.module.js';
import { UsersModule } from './users/users.module.js';
import { AuthModule } from './auth/auth.module.js';
import { TicketsModule } from './tickets/tickets.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { HealthModule } from './health/health.module.js';
import { AuditModule } from './audit/audit.module.js';
import { RedisModule } from './redis/redis.module.js';
import { RedisService } from './redis/redis.service.js';
import { RedisThrottlerStorage } from './common/throttler/redis-throttler.storage.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    // Turns on @Cron() jobs, e.g. AutoCloseJob: checks every 15 min, and a ticket
    // Waiting on User / Waiting on Admin with no activity for
    // more than 7 days gets closed
    ScheduleModule.forRoot(),

    PrismaModule,
    UsersModule,
    AuthModule,
    TicketsModule,
    CategoriesModule,
    HealthModule,
    // Audit trail: logs every POST / PUT / PATCH / DELETE, and GET /audit-logs (Admin)
    AuditModule,
    // Redis connection (global). If Redis is down the app keeps working.
    RedisModule,
    // GET /dashboard (Admin): ticket numbers, cached in Redis for 60 s
    DashboardModule,
    // GET /notifications, POST /notifications/:id/read (the bell)
    NotificationsModule,
    // Rate limit settings: 5 tries per 60 s, counted in Redis.
    // NOT a global guard: only routes with @UseGuards(ThrottlerGuard)
    // are limited (today: POST /auth/login).
    ThrottlerModule.forRootAsync({
      inject: [RedisService],
      useFactory: (redis: RedisService) => ({
        throttlers: [{ ttl: 60_000, limit: 5 }],
        storage: new RedisThrottlerStorage(redis),
      }),
    }),
  ],
  providers: [
    // Global guards run in THIS order for every request:
    // 1. JwtAuthGuard: is there a valid access token?  no -> 401
    //    (skipped for @Public routes)
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    // 2. RolesGuard: is the user's role allowed here?  no -> 403
    //    Routes without @Roles() or @Public() -> 403 (deny by default)
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
