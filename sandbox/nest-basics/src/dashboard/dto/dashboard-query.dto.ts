import { IsOptional, Matches } from 'class-validator';

const DAY = /^\d{4}-\d{2}-\d{2}$/; // YYYY-MM-DD

// Query for GET /dashboard?from=2026-12-01&to=2026-12-08
// Both are optional: without them the dashboard shows the last 30 days.
// Days are whole UTC days (the same days as the "tickets per day" chart).
export class DashboardQueryDto {
  @IsOptional()
  @Matches(DAY, { message: 'from must be YYYY-MM-DD' })
  from?: string;

  @IsOptional()
  @Matches(DAY, { message: 'to must be YYYY-MM-DD' })
  to?: string;
}
