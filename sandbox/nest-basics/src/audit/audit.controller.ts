import { Controller, Get, Query } from '@nestjs/common';

import { AuditService } from './audit.service.js';
import { QueryAuditLogsDto } from './dto/query-audit-logs.dto.js';

import { Roles } from '../common/decorators/roles.decorator.js';
import { UserRole } from '../users/user-role.enum.js';

// GET /api/audit-logs -> Admin only (User / Agent get 403 from RolesGuard)
@Controller('audit-logs')
@Roles(UserRole.ADMIN)
export class AuditController {
  constructor(
    private readonly auditService: AuditService,
  ) {}

  // GET /audit-logs?userId=1&action=UPDATE&entity=Ticket&from=2026-12-01&to=2026-12-01&page=1&limit=20
  @Get()
  findAll(@Query() query: QueryAuditLogsDto) {
    return this.auditService.findAll(query);
  }
}
