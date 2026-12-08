import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { TicketStatus } from '../ticket-status.enum.js';
import { TicketPriority } from '../ticket-priority.enum.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// Query for GET /tickets?ticketNumber=&title=&status=&priority=&fromDate=&toDate=
//   &assignedTo=&from=&to=&search=&page=&limit=
// Every filter is optional. Filters that are sent are combined (AND).
// Anything invalid (or an unknown parameter) -> 400 Bad Request.
export class QueryTicketsDto {
  // Part of the ticket number, e.g. "TK-000002" or just "2"
  @IsOptional()
  @IsString()
  @MaxLength(20)
  ticketNumber?: string;

  // Part of the title
  @IsOptional()
  @IsString()
  @MaxLength(100)
  title?: string;

  // Ticket's own From Date is on or after this day (YYYY-MM-DD)
  @IsOptional()
  @Matches(DAY, { message: 'fromDate must be in YYYY-MM-DD format' })
  fromDate?: string;

  // Ticket's own To Date is on or before this day (YYYY-MM-DD)
  @IsOptional()
  @Matches(DAY, { message: 'toDate must be in YYYY-MM-DD format' })
  toDate?: string;

  // An agent's user id, or "unassigned"
  @IsOptional()
  @Matches(/^(\d+|unassigned)$/, {
    message: 'assignedTo must be an agent id or "unassigned"',
  })
  assignedTo?: string;

  @IsOptional()
  @IsEnum(TicketStatus)
  status?: TicketStatus;

  @IsOptional()
  @IsEnum(TicketPriority)
  priority?: TicketPriority;

  // Created on or after this day (YYYY-MM-DD)
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'from must be in YYYY-MM-DD format',
  })
  from?: string;

  // Created on or before this day (YYYY-MM-DD)
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'to must be in YYYY-MM-DD format',
  })
  to?: string;

  // Text to look for in title, ticket number, description or agent name
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  // Page number, starting at 1
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  // Tickets per page, capped at 100
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 10;
}
