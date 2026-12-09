import { BadRequestException, Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';
import { dashboardCacheKey } from '../redis/cache-keys.js';
import { TicketPriority, TicketStatus } from '../generated/prisma/enums.js';
import { DashboardQueryDto } from './dto/dashboard-query.dto.js';

const CACHE_SECONDS = 60; // how long a saved answer stays in Redis
const DEFAULT_DAYS = 30; // no dates sent -> the last 30 days (today included)
const MAX_DAYS = 366; // longest range we allow (keeps the per-day list small)
const DAY_MS = 24 * 60 * 60 * 1000;

export type DashboardStats = {
  from: string; // the period these numbers are for (YYYY-MM-DD, UTC days)
  to: string;
  totalTickets: number; // tickets CREATED in the period
  byStatus: Record<string, number>;
  byPriority: Record<string, number>;
  perDay: { date: string; count: number }[]; // one entry per day, from -> to
  avgResolution: { hours: number | null; closedTickets: number };
  generatedAt: string;
};

@Injectable()
export class DashboardService {
  private readonly logger = new Logger('Dashboard');

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  // 1) Answer for this date range saved in Redis? -> return it (cache HIT)
  // 2) Not saved (or Redis down) -> count in MySQL, save it for 60 s (cache MISS)
  async getStats(query: DashboardQueryDto = {}): Promise<DashboardStats> {
    const { from, to } = this.resolveRange(query);
    const key = dashboardCacheKey(from, to);

    const cached = await this.redis.get(key);
    if (cached) {
      this.logger.log(`cache HIT  (${from} -> ${to})`);
      return JSON.parse(cached) as DashboardStats;
    }

    this.logger.log(`cache MISS (${from} -> ${to}) -> reading from the database`);
    const stats = await this.calculate(from, to);
    await this.redis.set(key, JSON.stringify(stats), CACHE_SECONDS);
    return stats;
  }

  // ?from / ?to -> a checked period. Missing values: last 30 days up to today.
  private resolveRange(query: DashboardQueryDto): { from: string; to: string } {
    // Check what was sent BEFORE using it (e.g. 2026-02-31 -> 400)
    if (query.from) this.checkDay(query.from, 'from');
    if (query.to) this.checkDay(query.to, 'to');

    const today = new Date().toISOString().slice(0, 10); // today as a UTC day

    const to = query.to ?? (query.from && query.from > today ? query.from : today);
    const from = query.from ?? this.addDays(to, -(DEFAULT_DAYS - 1));

    if (from > to) {
      throw new BadRequestException('from cannot be after to');
    }

    const days = this.daysBetween(from, to) + 1;
    if (days > MAX_DAYS) {
      throw new BadRequestException(`The date range can be at most ${MAX_DAYS} days`);
    }

    return { from, to };
  }

  // All the numbers for tickets CREATED between `from` and `to` (whole days)
  private async calculate(from: string, to: string): Promise<DashboardStats> {
    const start = new Date(`${from}T00:00:00.000Z`); // start of the from day
    const end = new Date(`${this.addDays(to, 1)}T00:00:00.000Z`); // start of the day AFTER to
    const inRange = { createdAt: { gte: start, lt: end } };

    // The 5 queries run at the same time
    const [statusRows, priorityRows, dayRows, avgRows, totalTickets] =
      await Promise.all([
        // a) per status   = SELECT status, COUNT(*) ... WHERE <period> GROUP BY status
        this.prisma.ticket.groupBy({ by: ['status'], where: inRange, _count: { _all: true } }),

        // b) per priority = SELECT priority, COUNT(*) ... WHERE <period> GROUP BY priority
        this.prisma.ticket.groupBy({ by: ['priority'], where: inRange, _count: { _all: true } }),

        // c) tickets created per day in the period
        this.prisma.$queryRaw<{ day: string; count: bigint }[]>`
          SELECT DATE_FORMAT(createdAt, '%Y-%m-%d') AS day, COUNT(*) AS count
          FROM Ticket
          WHERE createdAt >= ${start} AND createdAt < ${end}
          GROUP BY day
          ORDER BY day`,

        // d) average seconds created -> closed, for closed tickets of the period
        this.prisma.$queryRaw<{ avgSeconds: unknown; closed: bigint }[]>`
          SELECT AVG(TIMESTAMPDIFF(SECOND, createdAt, closedAt)) AS avgSeconds,
                 COUNT(*) AS closed
          FROM Ticket
          WHERE status = 'CLOSED' AND closedAt IS NOT NULL
            AND createdAt >= ${start} AND createdAt < ${end}`,

        // e) all tickets of the period
        this.prisma.ticket.count({ where: inRange }),
      ]);

    // Every status / priority starts at 0, so ones with no tickets still show
    const byStatus: Record<string, number> = Object.fromEntries(
      Object.values(TicketStatus).map((status) => [status, 0]),
    );
    for (const row of statusRows) byStatus[row.status] = row._count._all;

    const byPriority: Record<string, number> = Object.fromEntries(
      Object.values(TicketPriority).map((priority) => [priority, 0]),
    );
    for (const row of priorityRows) byPriority[row.priority] = row._count._all;

    // One entry per day from -> to; days without tickets get 0
    // (COUNT comes back as a BigInt -> Number, so it can be sent as JSON)
    const counts = new Map(dayRows.map((row) => [row.day, Number(row.count)]));
    const perDay: { date: string; count: number }[] = [];
    for (let date = from; date <= to; date = this.addDays(date, 1)) {
      perDay.push({ date, count: counts.get(date) ?? 0 });
    }

    const avgSeconds =
      avgRows[0]?.avgSeconds == null ? null : Number(avgRows[0].avgSeconds);

    return {
      from,
      to,
      totalTickets,
      byStatus,
      byPriority,
      perDay,
      avgResolution: {
        // seconds -> hours, 1 decimal (e.g. 26.4)
        hours: avgSeconds === null ? null : Math.round((avgSeconds / 3600) * 10) / 10,
        closedTickets: Number(avgRows[0]?.closed ?? 0),
      },
      generatedAt: new Date().toISOString(),
    };
  }

  // ---------- small date helpers (YYYY-MM-DD strings, UTC days) ----------

  // Rejects days that do not exist, e.g. 2026-02-31
  private checkDay(value: string, name: string) {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
      throw new BadRequestException(`${name} is not a valid date`);
    }
  }

  // "2026-12-08" + 1 -> "2026-12-09"
  private addDays(day: string, days: number): string {
    const date = new Date(`${day}T00:00:00.000Z`);
    return new Date(date.getTime() + days * DAY_MS).toISOString().slice(0, 10);
  }

  private daysBetween(from: string, to: string): number {
    return Math.round(
      (new Date(`${to}T00:00:00.000Z`).getTime() - new Date(`${from}T00:00:00.000Z`).getTime()) /
        DAY_MS,
    );
  }
}
