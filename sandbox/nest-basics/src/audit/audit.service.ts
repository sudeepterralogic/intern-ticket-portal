import { BadRequestException, Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface.js';
import {
  QueryAuditLogsDto,
  type AuditActionName,
} from './dto/query-audit-logs.dto.js';

// First part of the URL -> the entity name saved in the log
const ENTITY_BY_RESOURCE: Record<string, string> = {
  tickets: 'Ticket',
  users: 'User',
  categories: 'Category',
  attachments: 'Attachment',
};

// These are NEVER stored in the audit trail
const SECRET_KEYS = new Set([
  'password',
  'access_token',
  'accessToken',
  'refreshToken',
  'refresh_token',
  'tokenHash',
]);

export type AuditEntry = {
  user?: AuthenticatedUser;
  action: AuditActionName;
  method: string;
  path: string;
  statusCode: number;
  entity: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
};

@Injectable()
export class AuditService {
  private readonly logger = new Logger('Audit');

  constructor(
    private readonly prisma: PrismaService,
  ) {}

  // "/api/tickets/TK-000002/status?x=1" -> { entity: "Ticket", entityId: "TK-000002" }
  describe(path: string): { entity: string; entityId: string | null } {
    const [resource = '', id] = path
      .split('?')[0]
      .replace(/^\/api\//, '')
      .split('/');

    return {
      entity: ENTITY_BY_RESOURCE[resource] ?? resource,
      entityId: id ? decodeURIComponent(id) : null,
    };
  }

  // The record as it is NOW (= "before"), or null if there is none (e.g. a create)
  async snapshot(entity: string, entityId: string | null): Promise<unknown> {
    if (!entityId) return null;

    if (entity === 'Ticket') {
      return this.prisma.ticket.findUnique({ where: { ticketNumber: entityId } });
    }

    const id = Number(entityId);
    if (!Number.isInteger(id)) return null;

    switch (entity) {
      case 'User':
        return this.prisma.user.findUnique({
          where: { id },
          omit: { password: true }, // never the password hash
        });
      case 'Category':
        return this.prisma.category.findUnique({ where: { id } });
      case 'Attachment':
        return this.prisma.ticketAttachment.findUnique({ where: { id } });
      default:
        return null;
    }
  }

  // Save one row. NEVER throws: a failed audit must not break the user's request.
  async record(entry: AuditEntry): Promise<void> {
    try {
      const before = this.clean(entry.before);
      const after = this.clean(entry.after);

      // For a create the id is only known afterwards: take it from the answer
      const afterObject =
        after && typeof after === 'object' && !Array.isArray(after)
          ? (after as Record<string, unknown>)
          : null;
      const entityId =
        entry.entityId ??
        (typeof afterObject?.ticketNumber === 'string' ? afterObject.ticketNumber : null) ??
        (afterObject?.id != null ? String(afterObject.id) : null);

      await this.prisma.auditLog.create({
        data: {
          userId: entry.user?.id ?? null,
          userName: entry.user?.username ?? null,
          action: entry.action,
          method: entry.method,
          path: entry.path.slice(0, 255),
          entity: entry.entity.slice(0, 50),
          entityId: entityId ? entityId.slice(0, 50) : null,
          before: before ?? Prisma.JsonNull,
          after: after ?? Prisma.JsonNull,
          statusCode: entry.statusCode,
        },
      });
    } catch (error) {
      this.logger.warn(
        `Could not save audit log for ${entry.method} ${entry.path}: ${(error as Error).message}`,
      );
    }
  }

  // GET /audit-logs -> one page of logs, newest first: { items, total, page, limit }
  async findAll(query: QueryAuditLogsDto) {
    const { userId, action, entity, from, to, page, limit } = query;

    const fromDate = from ? this.startOfDay(from, 'from') : undefined;
    const toDate = to ? this.startOfDay(to, 'to') : undefined;

    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException('from cannot be after to');
    }

    const where: Prisma.AuditLogWhereInput = {
      ...(userId && { userId }),
      ...(action && { action }),
      ...(entity && { entity }),
      ...((fromDate || toDate) && {
        createdAt: {
          ...(fromDate && { gte: fromDate }), // from the start of "from"
          // up to the END of "to" (= before the start of the next day)
          ...(toDate && { lt: new Date(toDate.getFullYear(), toDate.getMonth(), toDate.getDate() + 1) }),
        },
      }),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return { items, total, page, limit };
  }

  // ---------- helpers ----------

  // Any value -> plain JSON, without secret fields (null if there is nothing)
  private clean(value: unknown): Prisma.InputJsonValue | null {
    if (value === undefined || value === null) return null;

    const json = JSON.stringify(value, (key, v: unknown) =>
      SECRET_KEYS.has(key) ? undefined : v,
    );

    return json === undefined ? null : (JSON.parse(json) as Prisma.InputJsonValue);
  }

  // "2026-12-01" -> that day at 00:00 (server time); rejects e.g. "2026-02-31"
  private startOfDay(value: string, name: string): Date {
    const [y, m, d] = value.split('-').map(Number);
    const date = new Date(y, m - 1, d);

    if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
      throw new BadRequestException(`${name} is not a valid date`);
    }
    return date;
  }
}
