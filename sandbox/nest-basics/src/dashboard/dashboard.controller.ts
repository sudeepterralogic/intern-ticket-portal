import { Controller, Get, Query } from '@nestjs/common';

import { DashboardService } from './dashboard.service.js';
import { DashboardQueryDto } from './dto/dashboard-query.dto.js';

import { Roles } from '../common/decorators/roles.decorator.js';
import { UserRole } from '../users/user-role.enum.js';

// Numbers about ALL tickets -> Admin only (User / Agent get 403 from RolesGuard)
@Controller('dashboard')
@Roles(UserRole.ADMIN)
export class DashboardController {
  constructor(
    private readonly dashboardService: DashboardService,
  ) {}

  // GET /api/dashboard                              -> last 30 days
  // GET /api/dashboard?from=2026-12-01&to=2026-12-08 -> only that period
  @Get()
  getStats(@Query() query: DashboardQueryDto) {
    return this.dashboardService.getStats(query);
  }
}
