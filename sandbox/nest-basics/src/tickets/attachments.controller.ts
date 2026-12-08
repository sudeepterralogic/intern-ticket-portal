import {
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  StreamableFile,
} from '@nestjs/common';

import { TicketsService } from './tickets.service.js';

import { AuthUser } from '../auth/decorators/auth-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { UserRole } from '../users/user-role.enum.js';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface.js';

// The ONLY way to get an uploaded file (uploads/ is not public).
@Controller('attachments')
export class AttachmentsController {
  constructor(
    private readonly ticketsService: TicketsService,
  ) {}

  // GET /attachments/:id -> the file, only for people who can see its ticket
  // (Admin, the ticket's creator, or its assigned Agent; else 403)
  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.AGENT, UserRole.USER)
  async download(
    @Param('id', ParseIntPipe) id: number,
    @AuthUser() user: AuthenticatedUser,
  ) {
    const { attachment, stream } = await this.ticketsService.getAttachmentFile(id, user);

    return new StreamableFile(stream, {
      type: attachment.mimeType,
      length: attachment.size,
      // "attachment" = download it, with the original name (safely encoded)
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(attachment.originalName)}`,
    });
  }

  // DELETE /attachments/:id -> removes the row AND the file on disk.
  // Admin can delete any file; others only files they uploaded (else 403).
  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.AGENT, UserRole.USER)
  remove(
    @Param('id', ParseIntPipe) id: number,
    @AuthUser() user: AuthenticatedUser,
  ) {
    return this.ticketsService.deleteAttachment(id, user);
  }
}
