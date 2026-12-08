import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const DAY = /^\d{4}-\d{2}-\d{2}$/; // YYYY-MM-DD

export const AUDIT_ACTIONS = ['CREATE', 'UPDATE', 'DELETE'] as const;
export type AuditActionName = (typeof AUDIT_ACTIONS)[number];

// Query for GET /audit-logs?userId=&action=&entity=&from=&to=&page=&limit=
// Every filter is optional; the ones that are sent are combined (AND).
// Anything invalid (or an unknown parameter) -> 400 Bad Request.
export class QueryAuditLogsDto {
  // Who made the change, e.g. ?userId=1
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  userId?: number;

  // ?action=CREATE | UPDATE | DELETE
  @IsOptional()
  @IsIn(AUDIT_ACTIONS, { message: 'action must be one of: CREATE, UPDATE, DELETE' })
  action?: AuditActionName;

  // What was changed, e.g. ?entity=Ticket or ?entity=User
  @IsOptional()
  @IsString()
  @MaxLength(50)
  entity?: string;

  // Date range on the time of the change (whole days, server time)
  @IsOptional()
  @Matches(DAY, { message: 'from must be YYYY-MM-DD' })
  from?: string;

  @IsOptional()
  @Matches(DAY, { message: 'to must be YYYY-MM-DD' })
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;
}
