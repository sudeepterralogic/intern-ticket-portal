
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, unlink } from 'node:fs/promises';
import { join } from 'node:path';

import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { RedisService } from '../redis/redis.service.js';
import { DASHBOARD_CACHE_PREFIX } from '../redis/cache-keys.js';

import { CreateTicketDto } from './dto/create-ticket.dto.js';
import { UpdateTicketDto } from './dto/update-ticket.dto.js';
import { UpdateDatesDto } from './dto/update-dates.dto.js';
import { QueryTicketsDto } from './dto/query-tickets.dto.js';
import { ReplyTicketDto } from './dto/reply-ticket.dto.js';

import { TicketStatus } from './ticket-status.enum.js';
import {
  statusAfterAgentReply,
  statusAfterCustomerReply,
} from './ticket-status.js';
import { UPLOAD_DIR } from './attachment-rules.js';
import { canViewTicket } from './ticket-access.js';
import { TicketsGateway } from './tickets.gateway.js';
import { NotificationsService } from '../notifications/notifications.service.js';

// IN_PROGRESS -> "In Progress" (for notification messages)
const statusLabel = (status: string) =>
  status
    .toLowerCase()
    .split('_')
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ');
import { UserRole } from '../users/user-role.enum.js';

type AuthenticatedUser = {
  id: number;
  username: string; // shown as "updatedBy" in the real-time event
  role: UserRole;
};

// The parts of multer's uploaded file that we use
type UploadedFileInfo = {
  originalname: string; // name on the user's computer, e.g. "photo.jpg"
  filename: string; // random name multer saved it as in uploads/
  path: string; // full path on disk
  mimetype: string;
  size: number;
};

// What we send back about an attachment (never the name/path on disk)
const attachmentFields = {
  id: true,
  originalName: true,
  mimeType: true,
  size: true,
  createdAt: true,
  // uploadedBy.id lets the frontend show "Delete" only to the uploader (and Admin)
  uploadedBy: { select: { id: true, name: true, role: true } },
} as const;

const ticketRelations = {
  category: true,
  createdBy: {
    select: {
      id: true,
      name: true,
      email: true,
      role: true, // used by the reply status rule
    },
  },
  assignedTo: {
    select: {
      id: true,
      name: true,
      email: true,
    },
  },
} as const;

// One ticket = its relations + the conversation (oldest reply first).
// The list (findAll) does not load replies, so it stays fast.
const ticketWithReplies = {
  ...ticketRelations,
  replies: {
    orderBy: { createdAt: 'asc' },
    include: {
      author: {
        select: {
          id: true,
          name: true,
          role: true,
        },
      },
    },
  },
  // File names only; the files are downloaded via GET /attachments/:id
  attachments: {
    orderBy: { createdAt: 'asc' },
    select: attachmentFields,
  },
} as const;

@Injectable()
export class TicketsService {
  private readonly logger = new Logger('TicketsService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    // Pushes "ticket-updated" to everyone watching the ticket (Socket.io)
    private readonly gateway: TicketsGateway,
    private readonly notifications: NotificationsService,
  ) {}

  // Bell notifications for the people on the ticket (creator + assigned agent),
  // NOT for the person who made the change. Saved in the database, then pushed
  // live to each person's "user:<id>" socket room.
  // Never throws: the ticket change is already saved, a failed notification
  // must not turn it into an error.
  private async notifyPeople(
    ticket: { id: number; createdById: number; assignedToId: number | null },
    actor: AuthenticatedUser,
    type: 'status' | 'reply',
    message: string,
  ) {
    const userIds = [...new Set([ticket.createdById, ticket.assignedToId])].filter(
      (id): id is number => id !== null && id !== actor.id,
    );
    if (userIds.length === 0) return;

    try {
      const saved = await this.notifications.createForUsers(userIds, {
        ticketId: ticket.id,
        type,
        message,
      });
      for (const { userId, notification } of saved) {
        this.gateway.emitToUser(userId, 'notification', notification);
      }
    } catch (error) {
      this.logger.warn(`Could not create notifications: ${String(error)}`);
    }
  }

  // A ticket changed -> the saved dashboard numbers are old now.
  // Delete them for EVERY date range; the next GET /dashboard counts again.
  // (Never throws.)
  private clearDashboardCache() {
    return this.redis.delByPrefix(DASHBOARD_CACHE_PREFIX);
  }

  // Generate ticket number from database ID
  private generateTicketNumber(id: number): string {
    return `TK-${String(id).padStart(6, '0')}`;
  }

  // Create ticket
  async create(dto: CreateTicketDto, userId: number) {
    const category = await this.prisma.category.findUnique({
      where: { id: dto.category },
    });

    if (!category) {
      throw new BadRequestException('Category not found');
    }

    const ticket = await this.prisma.$transaction(async (tx) => {
      const created = await tx.ticket.create({
        data: {
          // Short temporary number (4 + 16 = 20 chars, fits VarChar(20)).
          // It is replaced with the real TK-000001 number just below.
          ticketNumber: `TMP-${randomUUID().slice(0, 16)}`,
          title: dto.title,
          description: dto.description,
          categoryId: dto.category,
          priority: dto.priority ?? 'MEDIUM',
          status: 'OPEN',
          createdById: userId,
        },
      });

      return tx.ticket.update({
        where: { id: created.id },
        data: {
          ticketNumber: this.generateTicketNumber(created.id),
        },
        include: ticketRelations,
      });
    });

    await this.clearDashboardCache();
    return ticket;
  }

  // Get all tickets (optionally only those created between fromDate and toDate)
  async findAll(user: AuthenticatedUser, query: QueryTicketsDto) {
    const {
      ticketNumber,
      title,
      status,
      priority,
      fromDate,
      toDate,
      assignedTo,
      from,
      to,
      search,
      page = 1,
      limit = 10,
    } = query;

    // 1. Role rule (always applied): User -> own, Agent -> assigned, Admin -> all
    const roleFilter: Prisma.TicketWhereInput =
      user.role === UserRole.USER
        ? { createdById: user.id }
        : user.role === UserRole.AGENT
          ? { assignedToId: user.id }
          : {};

    // 2. Created-date range (also checks from <= to)
    const createdAt = this.buildDateFilter(from, to);

    // 3. Ticket's own From Date / To Date (the dates set in the table)
    const ticketFrom = fromDate ? this.toDateOnly(fromDate, 'fromDate') : null;
    const ticketTo = toDate ? this.toDateOnly(toDate, 'toDate') : null;

    if (ticketFrom && ticketTo && ticketFrom > ticketTo) {
      throw new BadRequestException('fromDate cannot be after toDate');
    }

    // 4. Every filter that was sent goes into one list
    const filters: Prisma.TicketWhereInput[] = [roleFilter];

    if (ticketNumber) filters.push({ ticketNumber: { contains: ticketNumber } });
    if (title) filters.push({ title: { contains: title } });
    if (status) filters.push({ status });
    if (priority) filters.push({ priority });
    if (createdAt) filters.push({ createdAt });
    if (ticketFrom) filters.push({ fromDate: { gte: ticketFrom } });
    if (ticketTo) filters.push({ toDate: { lte: ticketTo } });

    if (assignedTo) {
      filters.push({
        assignedToId: assignedTo === 'unassigned' ? null : Number(assignedTo),
      });
    }

    if (search) {
      filters.push({
        OR: [
          { title: { contains: search } },
          { ticketNumber: { contains: search } },
          { description: { contains: search } },
          { assignedTo: { name: { contains: search } } },
        ],
      });
    }

    // AND: a ticket must match the role rule AND every filter.
    // (Using AND - not one merged object - means an Agent's assignedTo
    // filter can never replace the "only my tickets" rule.)
    const where: Prisma.TicketWhereInput = { AND: filters };

    // 4. One page of tickets + the total number that match, in one trip
    const [items, total] = await this.prisma.$transaction([
      this.prisma.ticket.findMany({
        where,
        include: ticketRelations,
        orderBy: { createdAt: 'desc' }, // newest first
        skip: (page - 1) * limit, // jump over the earlier pages
        take: limit, // how many tickets to return
      }),
      this.prisma.ticket.count({ where }),
    ]);

    return { items, total, page, limit };
  }

  // Get one ticket by its ticket number (TK-000002)
  async findOne(ticketNumber: string, user: AuthenticatedUser) {
    const ticket = await this.getTicket(ticketNumber);

    this.checkReadAccess(ticket, user);

    return ticket;
  }

  // Set the ticket's From Date / To Date (e.g. today -> day after tomorrow)
  async updateDates(
    ticketNumber: string,
    dto: UpdateDatesDto,
    user: AuthenticatedUser,
  ) {
    const ticket = await this.getTicket(ticketNumber);

    // Same people who can see the ticket can set its dates
    this.checkReadAccess(ticket, user);

    // A date that was not sent keeps its current value
    const fromDate =
      dto.fromDate === undefined
        ? ticket.fromDate
        : this.toDateOnly(dto.fromDate, 'fromDate');

    const toDate =
      dto.toDate === undefined
        ? ticket.toDate
        : this.toDateOnly(dto.toDate, 'toDate');

    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException('From Date cannot be after To Date');
    }

    const updated = await this.prisma.ticket.update({
      where: { id: ticket.id },
      data: { fromDate, toDate },
      include: ticketRelations,
    });

    await this.clearDashboardCache();
    return updated;
  }

  // Update ticket
  async update(
    ticketNumber: string,
    dto: UpdateTicketDto,
    user: AuthenticatedUser,
  ) {
    const ticket = await this.getTicket(ticketNumber);

    if (
      user.role !== UserRole.ADMIN &&
      ticket.createdById !== user.id
    ) {
      throw new ForbiddenException(
        'You cannot update this ticket',
      );
    }

    if (dto.category !== undefined) {
      const category = await this.prisma.category.findUnique({
        where: { id: dto.category },
      });

      if (!category) {
        throw new BadRequestException('Category not found');
      }
    }

    const updated = await this.prisma.ticket.update({
      where: { id: ticket.id },
      data: {
        ...(dto.title !== undefined && {
          title: dto.title,
        }),
        ...(dto.description !== undefined && {
          description: dto.description,
        }),
        ...(dto.category !== undefined && {
          categoryId: dto.category,
        }),
        ...(dto.priority !== undefined && {
          priority: dto.priority,
        }),
      },
      include: ticketRelations,
    });

    await this.clearDashboardCache();
    return updated;
  }

  // Update ticket status
  async updateStatus(
    ticketNumber: string,
    status: TicketStatus,
    user: AuthenticatedUser,
  ) {
    const ticket = await this.getTicket(ticketNumber);

    const isAdmin = user.role === UserRole.ADMIN;

    const isAssignedAgent =
      user.role === UserRole.AGENT &&
      ticket.assignedToId === user.id;

    if (!isAdmin && !isAssignedAgent) {
      throw new ForbiddenException(
        'Only an Admin or the assigned Agent can update ticket status',
      );
    }

    const updated = await this.prisma.ticket.update({
      where: { id: ticket.id },
      data: {
        status,
        // CLOSED -> remember WHEN (keep the old time if it was already closed).
        // Any other status (re-opened) -> no close time.
        closedAt:
          status === TicketStatus.CLOSED ? (ticket.closedAt ?? new Date()) : null,
      },
      include: ticketRelations,
    });

    await this.clearDashboardCache();

    // Saved -> tell everyone in room ticket:<number> (real time)
    this.gateway.emitTicketUpdated({
      ticketNumber: updated.ticketNumber,
      type: 'status',
      status: updated.status,
      reply: null,
      updatedBy: { id: user.id, name: user.username },
      at: new Date().toISOString(),
    });

    // Bell: "abc changed TK-000017 to In Progress"
    await this.notifyPeople(
      ticket,
      user,
      'status',
      `${user.username} changed ${updated.ticketNumber} to ${statusLabel(updated.status)}`,
    );

    return updated;
  }

  // Add a reply to the conversation and move the status on
  //   User / Admin reply                 -> WAITING_ON_AGENT
  //   Agent reply (last writer was User)  -> WAITING_ON_USER
  //   Agent reply (last writer was Admin) -> WAITING_ON_ADMIN
  //   CLOSED ticket                      -> 400
  async reply(
    ticketNumber: string,
    dto: ReplyTicketDto,
    user: AuthenticatedUser,
  ) {
    const ticket = await this.getTicket(ticketNumber);

    // Only people who can see the ticket can reply (else 403)
    this.checkReadAccess(ticket, user);

    // Status rule (throws 400 for a CLOSED ticket)
    //   User or Admin reply -> WAITING_ON_AGENT
    //   Agent reply         -> WAITING_ON_USER or WAITING_ON_ADMIN,
    //                          depending on who the agent is answering
    const current = ticket.status as TicketStatus;
    let newStatus: TicketStatus;

    if (user.role === UserRole.AGENT) {
      // The agent answers the last person (User/Admin) who wrote before.
      // If nobody else has written yet, the person who created the ticket.
      const lastOther = [...ticket.replies]
        .reverse()
        .find((r) => r.author.role !== UserRole.AGENT);
      const answeringRole = lastOther
        ? lastOther.author.role
        : ticket.createdBy.role;

      newStatus = statusAfterAgentReply(
        current,
        answeringRole === UserRole.ADMIN ? 'Admin' : 'User',
      );
    } else {
      newStatus = statusAfterCustomerReply(current);
    }

    // Save the reply AND change the status together (all or nothing)
    const [savedReply] = await this.prisma.$transaction([
      this.prisma.ticketReply.create({
        data: {
          ticketId: ticket.id,
          authorId: user.id, // from the login token, never from the body
          message: dto.message.trim(),
        },
      }),
      this.prisma.ticket.update({
        where: { id: ticket.id },
        data: { status: newStatus },
      }),
    ]);

    await this.clearDashboardCache();

    // Saved -> tell everyone in room ticket:<number> (real time)
    this.gateway.emitTicketUpdated({
      ticketNumber: ticket.ticketNumber,
      type: 'reply',
      status: newStatus,
      reply: {
        id: savedReply.id,
        message: savedReply.message,
        author: user.username,
      },
      updatedBy: { id: user.id, name: user.username },
      at: new Date().toISOString(),
    });

    // Bell: "abc replied on TK-000017"
    await this.notifyPeople(
      ticket,
      user,
      'reply',
      `${user.username} replied on ${ticket.ticketNumber}`,
    );

    // Return the ticket with all its replies
    return this.getTicket(ticketNumber);
  }

  // POST /tickets/:ticketNumber/attachments
  // multer has ALREADY saved the file to uploads/ when we get here,
  // so if anything fails we delete it again (no leftover files).
  async addAttachment(
    ticketNumber: string,
    file: UploadedFileInfo | undefined,
    user: AuthenticatedUser,
  ) {
    if (!file) {
      throw new BadRequestException('Please choose a file (form field "file")');
    }

    try {
      const ticket = await this.getTicket(ticketNumber); // 404 if not found
      this.checkReadAccess(ticket, user); // 403 if not allowed

      return await this.prisma.ticketAttachment.create({
        data: {
          originalName: file.originalname.slice(0, 255),
          storedName: file.filename,
          mimeType: file.mimetype,
          size: file.size,
          ticketId: ticket.id,
          uploadedById: user.id, // from the login token, never from the body
        },
        select: attachmentFields,
      });
    } catch (error) {
      await unlink(file.path).catch(() => undefined);
      throw error;
    }
  }

  // DELETE /attachments/:id
  // Allowed: Admin, or the person who uploaded it (and can still see the ticket).
  async deleteAttachment(id: number, user: AuthenticatedUser) {
    const attachment = await this.prisma.ticketAttachment.findUnique({
      where: { id },
      include: { ticket: { select: { createdById: true, assignedToId: true } } },
    });

    if (!attachment) {
      throw new NotFoundException('Attachment not found');
    }

    this.checkReadAccess(attachment.ticket, user); // can't see the ticket -> 403

    const isAdmin = user.role === UserRole.ADMIN;
    if (!isAdmin && attachment.uploadedById !== user.id) {
      throw new ForbiddenException('You can only delete files you uploaded');
    }

    // Row first, then the file. A missing file is fine (already gone).
    await this.prisma.ticketAttachment.delete({ where: { id } });
    await unlink(join(UPLOAD_DIR, attachment.storedName)).catch(() => undefined);

    return { message: 'Attachment deleted', id };
  }

  // GET /attachments/:id -> checks access, then opens the file for reading
  async getAttachmentFile(id: number, user: AuthenticatedUser) {
    const attachment = await this.prisma.ticketAttachment.findUnique({
      where: { id },
      include: { ticket: { select: { createdById: true, assignedToId: true } } },
    });

    if (!attachment) {
      throw new NotFoundException('Attachment not found');
    }

    // Same rule as viewing the ticket: Admin, creator or assigned agent -> else 403
    this.checkReadAccess(attachment.ticket, user);

    // storedName is OUR random name (never the user's), so no "../" tricks
    const filePath = join(UPLOAD_DIR, attachment.storedName);

    try {
      await access(filePath);
    } catch {
      throw new NotFoundException('File is missing on the server');
    }

    return { attachment, stream: createReadStream(filePath) };
  }

  // Assign ticket
  async assign(ticketNumber: string, assignedTo: number | null) {
    const ticket = await this.getTicket(ticketNumber);

    if (assignedTo !== null) {
      const agent = await this.prisma.user.findUnique({
        where: { id: assignedTo },
      });

      if (!agent) {
        throw new NotFoundException('User not found');
      }

      if (agent.role !== UserRole.AGENT) {
        throw new ForbiddenException(
          'Ticket can only be assigned to an Agent',
        );
      }

      if (!agent.isActive) {
        throw new BadRequestException(
          'Ticket cannot be assigned to an inactive Agent',
        );
      }
    }

    const updated = await this.prisma.ticket.update({
      where: { id: ticket.id },
      data: {
        assignedToId: assignedTo,
      },
      include: ticketRelations,
    });

    await this.clearDashboardCache();
    return updated;
  }

  // Delete ticket
  async remove(ticketNumber: string, user: AuthenticatedUser) {
    const ticket = await this.getTicket(ticketNumber);

    if (
      user.role !== UserRole.ADMIN &&
      ticket.createdById !== user.id
    ) {
      throw new ForbiddenException(
        'You cannot delete this ticket',
      );
    }

    await this.prisma.ticket.delete({
      where: { id: ticket.id },
    });

    await this.clearDashboardCache();

    return {
      message: 'Ticket deleted successfully',
    };
  }

  // Find ticket by its ticket number (TK-000002)
  private async getTicket(ticketNumber: string) {
    const ticket = await this.prisma.ticket.findUnique({
      where: { ticketNumber },
      include: ticketWithReplies,
    });

    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    return ticket;
  }

  // Turn fromDate / toDate into a Prisma date filter on createdAt
  private buildDateFilter(fromDate?: string, toDate?: string) {
    if (!fromDate && !toDate) {
      return undefined;
    }

    const from = fromDate ? this.parseDay(fromDate, 'from') : undefined;
    const to = toDate ? this.parseDay(toDate, 'to') : undefined;

    if (from && to && from > to) {
      throw new BadRequestException('From Date cannot be after To Date');
    }

    const filter: { gte?: Date; lt?: Date } = {};

    if (from) {
      // From the start of the From day
      filter.gte = from;
    }

    if (to) {
      // Up to the end of the To day (before midnight of the next day)
      const nextDay = new Date(to);
      nextDay.setDate(nextDay.getDate() + 1);
      filter.lt = nextDay;
    }

    return filter;
  }

  // Check the date is YYYY-MM-DD and return the start of that day
  private parseDay(value: string, name: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new BadRequestException(`${name} must be in YYYY-MM-DD format`);
    }

    const day = new Date(`${value}T00:00:00`);

    if (Number.isNaN(day.getTime())) {
      throw new BadRequestException(`${name} is not a valid date`);
    }

    return day;
  }

  // "2026-11-25" -> a date-only value for the database (null clears it)
  private toDateOnly(value: string | null, name: string) {
    if (value === null) {
      return null;
    }

    const day = new Date(`${value}T00:00:00.000Z`);

    // Rejects dates like 2026-02-31
    if (
      Number.isNaN(day.getTime()) ||
      day.toISOString().slice(0, 10) !== value
    ) {
      throw new BadRequestException(`${name} is not a valid date`);
    }

    return day;
  }

  // Check ticket read permission
  // Admin, the ticket's creator, or its assigned Agent -> else 403.
  // Only needs the two owner fields, so attachments can use it too.
  private checkReadAccess(
    ticket: { createdById: number; assignedToId: number | null },
    user: AuthenticatedUser,
  ) {
    // Same rule the socket gateway uses (see ticket-access.ts)
    if (!canViewTicket(ticket, user)) {
      throw new ForbiddenException(
        'You cannot view this ticket',
      );
    }
  }
}
