import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';

// How many notifications the bell shows
const LIST_LIMIT = 20;

// What the API (and the socket "notification" event) sends for one notification
const notificationFields = {
  id: true,
  type: true,
  message: true,
  readAt: true,
  createdAt: true,
  ticketId: true,
  ticket: { select: { ticketNumber: true } },
} as const;

export type NotificationView = {
  id: number;
  type: string;
  message: string;
  readAt: Date | null;
  createdAt: Date;
  ticketId: number;
  ticketNumber: string;
};

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  // GET /notifications -> MY newest notifications + how many are unread
  async list(userId: number) {
    const [rows, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { id: 'desc' },
        take: LIST_LIMIT,
        select: notificationFields,
      }),
      this.unreadCount(userId),
    ]);

    return { items: rows.map(toView), unreadCount };
  }

  // POST /notifications/:id/read
  // userId is in the WHERE: you can only mark YOUR OWN notification.
  // Someone else's id -> 404 (we don't even say that it exists).
  async markRead(id: number, userId: number) {
    const notification = await this.prisma.notification.findFirst({
      where: { id, userId },
      select: { readAt: true },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found');
    }

    // Already read -> keep the first read time
    if (!notification.readAt) {
      await this.prisma.notification.update({
        where: { id },
        data: { readAt: new Date() },
      });
    }

    // The bell uses this to update its number straight away
    return { id, unreadCount: await this.unreadCount(userId) };
  }

  // Called by TicketsService after a status change / reply was saved,
  // and by AutoCloseJob when it closes a ticket ('auto-close').
  // Returns the saved rows, so they can be pushed over the socket.
  async createForUsers(
    userIds: number[],
    data: { ticketId: number; type: 'status' | 'reply' | 'auto-close'; message: string },
  ): Promise<{ userId: number; notification: NotificationView }[]> {
    return Promise.all(
      userIds.map(async (userId) => {
        const row = await this.prisma.notification.create({
          data: { ...data, userId },
          select: notificationFields,
        });
        return { userId, notification: toView(row) };
      }),
    );
  }

  private unreadCount(userId: number) {
    return this.prisma.notification.count({ where: { userId, readAt: null } });
  }
}

// { ..., ticket: { ticketNumber } } -> { ..., ticketNumber }
function toView({
  ticket,
  ...rest
}: Omit<NotificationView, 'ticketNumber'> & {
  ticket: { ticketNumber: string };
}): NotificationView {
  return { ...rest, ticketNumber: ticket.ticketNumber };
}
