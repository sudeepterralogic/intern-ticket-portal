import { Controller, Get, HttpCode, Param, ParseIntPipe, Post } from '@nestjs/common';

import { NotificationsService } from './notifications.service.js';

import { Roles } from '../common/decorators/roles.decorator.js';
import { AuthUser } from '../auth/decorators/auth-user.decorator.js';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface.js';
import { UserRole } from '../users/user-role.enum.js';

// Everyone who is logged in has their OWN notifications.
// The user always comes from the token, never from the URL.
@Controller('notifications')
@Roles(UserRole.ADMIN, UserRole.AGENT, UserRole.USER)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  // GET /api/notifications -> { items: [...20 newest], unreadCount }
  @Get()
  list(@AuthUser() user: AuthenticatedUser) {
    return this.notifications.list(user.id);
  }

  // POST /api/notifications/5/read -> { id: 5, unreadCount: 2 }
  @Post(':id/read')
  @HttpCode(200)
  markRead(
    @Param('id', ParseIntPipe) id: number,
    @AuthUser() user: AuthenticatedUser,
  ) {
    return this.notifications.markRead(id, user.id);
  }
}
