import { Controller, Get } from '@nestjs/common';

import { AuthUser } from '../auth/decorators/auth-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { UserRole } from '../users/user-role.enum.js';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface.js';
import { AutoCloseJob } from './auto-close.job.js';

// Monitoring of scheduled jobs (the "Auto-close" page in the frontend)
@Controller('jobs')
export class JobsController {
  constructor(private readonly autoCloseJob: AutoCloseJob) {}

  // GET /api/jobs/auto-close -> settings, next run time, the 20 newest runs.
  // Every role can look; a User / Agent only sees THEIR tickets in each run.
  @Get('auto-close')
  @Roles(UserRole.ADMIN, UserRole.AGENT, UserRole.USER)
  autoClose(@AuthUser() user: AuthenticatedUser) {
    return this.autoCloseJob.getMonitor(user);
  }
}
