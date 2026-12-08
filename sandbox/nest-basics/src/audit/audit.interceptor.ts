import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Observable, tap } from 'rxjs';

import { AuditService } from './audit.service.js';
import type { AuditActionName } from './dto/query-audit-logs.dto.js';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface.js';

// Which HTTP methods are logged, and as what.
// GET is NOT in this list -> reads are never logged.
const ACTION_BY_METHOD: Record<string, AuditActionName> = {
  POST: 'CREATE',
  PUT: 'UPDATE',
  PATCH: 'UPDATE',
  DELETE: 'DELETE',
};

// Runs around EVERY route (registered with APP_INTERCEPTOR in AuditModule).
//   1. not a change (GET...) or /auth/* -> do nothing
//   2. load the record as it is now          -> "before"
//   3. let the route run
//   4. only if it SUCCEEDED, save a row with what the route returned -> "after"
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly audit: AuditService,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<Request & { user?: AuthenticatedUser }>();
    const response = http.getResponse<Response>();

    const action = ACTION_BY_METHOD[request.method];
    const path = request.originalUrl;

    // Reads, and login / refresh / logout (they carry passwords and tokens)
    if (!action || path.startsWith('/api/auth/')) {
      return next.handle();
    }

    // BEFORE: read it now, before the route changes it
    const { entity, entityId } = this.audit.describe(path);
    const before = await this.audit.snapshot(entity, entityId).catch(() => null);

    return next.handle().pipe(
      // Runs only when the route succeeded; `body` is what it returned (= AFTER).
      // A failed request (400/403/404...) never reaches tap -> nothing is logged.
      tap((body: unknown) => {
        void this.audit.record({
          user: request.user,
          action,
          method: request.method,
          path,
          statusCode: response.statusCode,
          entity,
          entityId,
          before,
          after: body,
        });
      }),
    );
  }
}
