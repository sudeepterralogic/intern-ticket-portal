import { Injectable, Logger } from '@nestjs/common';
import { Cron, SchedulerRegistry } from '@nestjs/schedule';

import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';
import { DASHBOARD_CACHE_PREFIX } from '../redis/cache-keys.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { UserRole } from '../users/user-role.enum.js';
import { TicketStatus } from './ticket-status.enum.js';
import { TicketsGateway } from './tickets.gateway.js';
import { canViewTicket } from './ticket-access.js';

// How long a ticket may sit in a "waiting" status with no reply before it is
// closed automatically: 7 days (7 × 24 × 60 = 10080 minutes).
const AUTO_CLOSE_AFTER_MINUTES = 7 * 24 * 60;

// "7 day(s)", "2 hour(s)", "45 minute(s)" (for the log and the bell message)
function describeMinutes(minutes: number): string {
  if (minutes % (24 * 60) === 0) return `${minutes / (24 * 60)} day(s)`;
  if (minutes % 60 === 0) return `${minutes / 60} hour(s)`;
  return `${minutes} minute(s)`;
}

// The "waiting" statuses that are auto-closed: the agent has answered and
// the other side went quiet.
//   WAITING_ON_USER  - the agent answered a User,  the User did not reply
//   WAITING_ON_ADMIN - the agent answered an Admin, the Admin did not reply
// WAITING_ON_AGENT is NOT here on purpose: that means the agent has not
// answered yet, so closing it would leave someone without help.
const AUTO_CLOSE_STATUSES = [
  TicketStatus.WAITING_ON_USER,
  TicketStatus.WAITING_ON_ADMIN,
];

// The timer: '*/15 * * * *' = at minute 0, 15, 30 and 45 of every hour
const CRON_NAME = 'auto-close-waiting-tickets';
const CRON_EXPRESSION = '*/15 * * * *';
const CHECK_EVERY_MINUTES = 15;

// Name saved in JobRun.jobName; runs older than this are deleted
const JOB_NAME = 'auto-close';
const KEEP_RUNS_DAYS = 30;
const MONITOR_RUNS = 20; // how many runs the monitor page shows

// A ticket the job closed (saved in JobRun.closedTickets)
type ClosedTicket = {
  id: number;
  ticketNumber: string;
  status: string; // the status it had BEFORE it was closed
  createdById: number;
  assignedToId: number | null;
};

// Scheduled job: every 15 minutes, close tickets that are in one of the
// waiting statuses above and where nothing has happened for more than 7 days.
//
// "Nothing has happened" = updatedAt is older than that. Any change to the
// ticket (a reply, an edit) moves updatedAt, so the time starts again:
// a ticket can be closed a bit later (up to 15 min, the next check), never earlier.
//
// Safe to run twice: it only touches waiting tickets, and the ones it
// closes become CLOSED, so the next run does not find them again.
//
// Monitoring (Admin, User and Agent):
//   - the ticket's creator and assigned agent get a bell notification,
//   - an open ticket page updates live (socket "ticket-updated"),
//   - every run is saved in JobRun and shown on the "Auto-close" page.
@Injectable()
export class AutoCloseJob {
  private readonly logger = new Logger('AutoCloseJob');
  private running = false; // a slow run is never overlapped by the next one

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly notifications: NotificationsService,
    private readonly gateway: TicketsGateway,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  @Cron(CRON_EXPRESSION, { name: CRON_NAME })
  async handleCron(): Promise<void> {
    await this.closeStaleTickets('cron');
  }

  // Called by the timer ('cron') and by POST /tickets/auto-close/run ('manual').
  // Returns how many tickets were closed.
  async closeStaleTickets(
    trigger: 'cron' | 'manual' = 'manual',
    triggeredById: number | null = null,
  ): Promise<number> {
    if (this.running) {
      this.logger.warn('Auto-close: previous run still busy, skipped');
      return 0;
    }
    this.running = true;

    const runId = await this.startRun(trigger, triggeredById);
    const closed: ClosedTicket[] = [];

    try {
      const minutes = AUTO_CLOSE_AFTER_MINUTES;
      const cutoff = new Date(Date.now() - minutes * 60 * 1000); // now − 7 days
      const where = {
        status: { in: AUTO_CLOSE_STATUSES },
        updatedAt: { lt: cutoff },
      };

      // 1. Which tickets?
      const candidates = await this.prisma.ticket.findMany({
        where,
        select: {
          id: true,
          ticketNumber: true,
          status: true,
          createdById: true,
          assignedToId: true,
        },
      });

      // 2. Close them one by one, each time re-checking the SAME condition.
      //    A ticket that changed in between (e.g. the user just replied)
      //    is left alone, and we know exactly which ones were closed.
      for (const ticket of candidates) {
        const { count } = await this.prisma.ticket.updateMany({
          where: { id: ticket.id, ...where },
          data: { status: TicketStatus.CLOSED, closedAt: new Date() },
        });
        if (count === 1) closed.push(ticket);
      }

      // 3. Log how many
      if (closed.length === 0) {
        this.logger.log('Auto-close: nothing to close');
      } else {
        this.logger.log(
          `Auto-closed ${closed.length} ticket(s) waiting for more than ${describeMinutes(minutes)}: ` +
            closed.map((t) => `${t.ticketNumber} (${t.status})`).join(', '),
        );

        // 4. Dashboard numbers changed; tell the people on each ticket
        await this.redis.delByPrefix(DASHBOARD_CACHE_PREFIX);
        await this.tellPeople(closed, minutes);
      }

      await this.finishRun(runId, closed, null);
      return closed.length;
    } catch (error) {
      const message = (error as Error).message;
      this.logger.error(`Auto-close failed: ${message}`);
      await this.finishRun(runId, closed, message);
      return closed.length;
    } finally {
      this.running = false;
    }
  }

  // GET /jobs/auto-close (Admin, Agent, User): settings, next run, recent runs.
  // Admin sees every closed ticket; others only tickets they can view.
  async getMonitor(user: { id: number; role: UserRole }) {
    const isAdmin = user.role === UserRole.ADMIN;

    const runs = await this.prisma.jobRun.findMany({
      where: { jobName: JOB_NAME },
      orderBy: { id: 'desc' },
      take: MONITOR_RUNS,
    });

    return {
      settings: {
        checkEveryMinutes: CHECK_EVERY_MINUTES,
        closeAfterMinutes: AUTO_CLOSE_AFTER_MINUTES,
        closeAfterText: describeMinutes(AUTO_CLOSE_AFTER_MINUTES),
        statuses: AUTO_CLOSE_STATUSES,
      },
      nextRunAt: this.nextRunAt(),
      // Admin: count of ALL closed tickets. Others: only their own.
      scope: isAdmin ? 'all' : 'mine',
      runs: runs.map((run) => {
        const all = (run.closedTickets ?? []) as ClosedTicket[];
        const visible = isAdmin ? all : all.filter((t) => canViewTicket(t, user));
        return {
          id: run.id,
          trigger: run.trigger,
          startedAt: run.startedAt,
          finishedAt: run.finishedAt,
          closedCount: visible.length,
          tickets: visible.map((t) => ({
            id: t.id,
            ticketNumber: t.ticketNumber,
            previousStatus: t.status,
          })),
          // The error text is for the Admin only
          failed: run.error !== null,
          error: isAdmin ? run.error : null,
        };
      }),
    };
  }

  // ---------- helpers ----------

  // Bell notification for the creator + assigned agent, and a live update
  // for anyone who has the ticket open. Never throws.
  private async tellPeople(closed: ClosedTicket[], minutes: number) {
    for (const ticket of closed) {
      try {
        const userIds = [...new Set([ticket.createdById, ticket.assignedToId])].filter(
          (id): id is number => id !== null,
        );
        const saved = await this.notifications.createForUsers(userIds, {
          ticketId: ticket.id,
          type: 'auto-close',
          message: `${ticket.ticketNumber} was closed automatically (no reply for ${describeMinutes(minutes)})`,
        });
        for (const { userId, notification } of saved) {
          this.gateway.emitToUser(userId, 'notification', notification);
        }

        this.gateway.emitTicketUpdated({
          ticketNumber: ticket.ticketNumber,
          type: 'status',
          status: TicketStatus.CLOSED,
          reply: null,
          updatedBy: { id: 0, name: 'System (auto-close)' },
          at: new Date().toISOString(),
        });
      } catch (error) {
        this.logger.warn(`Could not notify for ${ticket.ticketNumber}: ${String(error)}`);
      }
    }
  }

  // Save "a run started"; also delete runs older than 30 days.
  // If the JobRun table can't be written, the job still runs (null id).
  private async startRun(trigger: 'cron' | 'manual', triggeredById: number | null) {
    try {
      await this.prisma.jobRun.deleteMany({
        where: {
          jobName: JOB_NAME,
          startedAt: { lt: new Date(Date.now() - KEEP_RUNS_DAYS * 24 * 60 * 60 * 1000) },
        },
      });
      const run = await this.prisma.jobRun.create({
        data: { jobName: JOB_NAME, trigger, triggeredById },
        select: { id: true },
      });
      return run.id;
    } catch (error) {
      this.logger.warn(`Could not save the job run: ${String(error)}`);
      return null;
    }
  }

  private async finishRun(runId: number | null, closed: ClosedTicket[], error: string | null) {
    if (runId === null) return;
    try {
      await this.prisma.jobRun.update({
        where: { id: runId },
        data: {
          finishedAt: new Date(),
          closedCount: closed.length,
          closedTickets: closed,
          error: error?.slice(0, 255) ?? null,
        },
      });
    } catch (e) {
      this.logger.warn(`Could not update the job run: ${String(e)}`);
    }
  }

  // When the timer fires next (null if it isn't registered, e.g. in tests)
  private nextRunAt(): string | null {
    try {
      return this.scheduler.getCronJob(CRON_NAME).nextDate().toJSDate().toISOString();
    } catch {
      return null;
    }
  }
}
