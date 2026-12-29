import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, map } from 'rxjs';

// Field names that must NEVER leave the server, at any depth.
const SECRET_KEYS = new Set(['password']);

// Returns a copy of `value` without secret keys, e.g.
//   { id: 1, password: '$2b$...' }              -> { id: 1 }
//   [{ createdBy: { name, password } }]          -> [{ createdBy: { name } }]
// Only plain objects { } and arrays are walked. Dates, Buffers and
// StreamableFile (file downloads) are left exactly as they are.
export function stripSecrets(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripSecrets);
  }

  if (
    value !== null &&
    typeof value === 'object' &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !SECRET_KEYS.has(key))
        .map(([key, child]) => [key, stripSecrets(child)]),
    );
  }

  return value;
}

// Safety net for EVERY response. The services already leave the password out
// (publicUserFields, issueTokens); this catches it if one ever forgets,
// e.g. a new query with `include: { user: true }`.
@Injectable()
export class StripSecretsInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    // Runs on the controller's answer, just before it is sent
    return next.handle().pipe(map(stripSecrets));
  }
}
