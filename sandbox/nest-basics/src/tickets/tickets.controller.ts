import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';

import { TicketsService } from './tickets.service.js';
import { AutoCloseJob } from './auto-close.job.js';
import { CreateTicketDto } from './dto/create-ticket.dto.js';
import { UpdateTicketDto } from './dto/update-ticket.dto.js';
import { UpdateStatusDto } from './dto/update-status.dto.js';
import { AssignTicketDto } from './dto/assign-ticket.dto.js';
import { UpdateDatesDto } from './dto/update-dates.dto.js';
import { QueryTicketsDto } from './dto/query-tickets.dto.js';
import { ReplyTicketDto } from './dto/reply-ticket.dto.js';
import { MAX_FILE_SIZE, UPLOAD_DIR, isAllowedFile } from './attachment-rules.js';
import { FileTooLargeInterceptor } from './file-too-large.interceptor.js';

import { AuthUser } from '../auth/decorators/auth-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { UserRole } from '../users/user-role.enum.js';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface.js';

@Controller('tickets')
export class TicketsController {
  constructor(
    private readonly ticketsService: TicketsService,
    private readonly autoCloseJob: AutoCloseJob,
  ) {}

  // POST /tickets/auto-close/run (Admin) -> { closed: 2 }
  // Runs the 15-minute auto-close job right now (same code as the cron),
  // so it can be tested without waiting.
  @Post('auto-close/run')
  @Roles(UserRole.ADMIN)
  async runAutoClose(@AuthUser() user: AuthenticatedUser) {
    return { closed: await this.autoCloseJob.closeStaleTickets('manual', user.id) };
  }

  // Users raise tickets; Admin can too. Agents only work on them.
  @Post()
  @Roles(UserRole.ADMIN, UserRole.USER)
  create(
    @Body() dto: CreateTicketDto,
    @AuthUser() user: AuthenticatedUser,
  ) {
    return this.ticketsService.create(dto, user.id);
  }

  // Everyone; the service filters: User -> own, Agent -> assigned, Admin -> all
  // GET /tickets?status=&priority=&from=&to=&search=&page=&limit=
  // Returns { items, total, page, limit }
  @Get()
  @Roles(UserRole.ADMIN, UserRole.AGENT, UserRole.USER)
  findAll(
    @AuthUser() user: AuthenticatedUser,
    @Query() query: QueryTicketsDto,
  ) {
    return this.ticketsService.findAll(user, query);
  }

  // Everyone; the service checks you own / are assigned / are Admin
  @Get(':ticketNumber')
  @Roles(UserRole.ADMIN, UserRole.AGENT, UserRole.USER)
  findOne(
    @Param('ticketNumber') ticketNumber: string,
    @AuthUser() user: AuthenticatedUser,
  ) {
    return this.ticketsService.findOne(ticketNumber, user);
  }

  // Edit title/description: the creator (User) or Admin
  @Patch(':ticketNumber')
  @Roles(UserRole.ADMIN, UserRole.USER)
  update(
    @Param('ticketNumber') ticketNumber: string,
    @Body() dto: UpdateTicketDto,
    @AuthUser() user: AuthenticatedUser,
  ) {
    return this.ticketsService.update(ticketNumber, dto, user);
  }

  // Change status: Agent working on it, or Admin
  @Patch(':ticketNumber/status')
  @Roles(UserRole.ADMIN, UserRole.AGENT)
  updateStatus(
    @Param('ticketNumber') ticketNumber: string,
    @Body() dto: UpdateStatusDto,
    @AuthUser() user: AuthenticatedUser,
  ) {
    return this.ticketsService.updateStatus(
      ticketNumber,
      dto.status,
      user,
    );
  }

  // Add a reply: the creator (User), the assigned Agent, or Admin.
  // User/Admin reply -> WAITING_ON_AGENT; Agent reply -> WAITING_ON_USER or
  // WAITING_ON_ADMIN (whoever wrote last); closed ticket -> 400.
  // Returns the ticket with all its replies.
  @Post(':ticketNumber/replies')
  @Roles(UserRole.ADMIN, UserRole.AGENT, UserRole.USER)
  reply(
    @Param('ticketNumber') ticketNumber: string,
    @Body() dto: ReplyTicketDto,
    @AuthUser() user: AuthenticatedUser,
  ) {
    return this.ticketsService.reply(ticketNumber, dto, user);
  }


  @Post(':ticketNumber/attachments')
  @Roles(UserRole.ADMIN, UserRole.AGENT, UserRole.USER)
  @UseInterceptors(
    FileTooLargeInterceptor, // must be FIRST so it can turn the 413 into 400
    FileInterceptor('file', {
      storage: multer.diskStorage({
        destination: UPLOAD_DIR, // multer creates the folder if missing
        // Random name on disk, e.g. 3f2a9c1e-7b4d-4a8e-9c1f-0a1b2c3d4e5f.jpg
        filename: (_req, file, cb) =>
          cb(null, `${randomUUID()}${extname(file.originalname).toLowerCase()}`),
      }),
      limits: { fileSize: MAX_FILE_SIZE, files: 1 },
      // Runs BEFORE saving: a wrong type never touches the disk
      fileFilter: (_req, file, cb) => {
        if (isAllowedFile(file.originalname, file.mimetype)) {
          cb(null, true);
        } else {
          cb(new BadRequestException('Only JPG, PNG, PDF and MP4 files are allowed (max 10 MB)'), false);
        }
      },
    }),
  )
  uploadAttachment(
    @Param('ticketNumber') ticketNumber: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @AuthUser() user: AuthenticatedUser,
  ) {
    return this.ticketsService.addAttachment(ticketNumber, file, user);
  }

  // Set the ticket's From Date / To Date: anyone who can see the ticket
  // (Admin, the creator, or the assigned Agent) - the service checks this
  @Patch(':ticketNumber/dates')
  @Roles(UserRole.ADMIN, UserRole.AGENT, UserRole.USER)
  updateDates(
    @Param('ticketNumber') ticketNumber: string,
    @Body() dto: UpdateDatesDto,
    @AuthUser() user: AuthenticatedUser,
  ) {
    return this.ticketsService.updateDates(ticketNumber, dto, user);
  }

  // Assign to an agent: Admin only
  @Patch(':ticketNumber/assign')
  @Roles(UserRole.ADMIN)
  assign(
    @Param('ticketNumber') ticketNumber: string,
    @Body() dto: AssignTicketDto,
  ) {
    return this.ticketsService.assign(ticketNumber, dto.assignedTo);
  }

  // Delete: the creator (User) or Admin
  @Delete(':ticketNumber')
  @Roles(UserRole.ADMIN, UserRole.USER)
  remove(
    @Param('ticketNumber') ticketNumber: string,
    @AuthUser() user: AuthenticatedUser,
  ) {
    return this.ticketsService.remove(ticketNumber, user);
  }
}