import { IsOptional, Matches } from 'class-validator';

// Body for PATCH /tickets/:ticketNumber/dates
// Send one or both dates as "YYYY-MM-DD". Send null to clear a date.
export class UpdateDatesDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'fromDate must be in YYYY-MM-DD format',
  })
  fromDate?: string | null;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'toDate must be in YYYY-MM-DD format',
  })
  toDate?: string | null;
}
