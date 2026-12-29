import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';

import { PrismaService } from '../prisma/prisma.service.js';
import { Public } from '../auth/decorators/public.decorator.js';
import type { JwtPayload } from '../auth/strategies/jwt.strategy.js';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface.js';
import { canViewTicket } from './ticket-access.js';
import { checkOrigin } from '../common/cors.js';

// What the server sends to a ticket's room when it changes
export interface TicketUpdatedEvent {
  ticketNumber: string;
  type: 'status' | 'reply';
  status: string;
  reply: { id: number; message: string; author: string } | null;
  updatedBy: { id: number; name: string };
  at: string;
}

// Every ticket has its own room: "ticket:TK-000017"
const roomFor = (ticketNumber: string) => `ticket:${ticketNumber}`;

// Every user has a personal room: "user:12" (used for notifications)
const roomForUser = (userId: number) => `user:${userId}`;

const TICKET_NUMBER = /^TK-\d{6}$/;

// REAL-TIME TICKET UPDATES (Socket.io, same port as the API: ws://localhost:3000)
//
//   1. connect      client sends its access token: io(url, { auth: { token } })
//                   no / bad / expired token -> refused (client gets connect_error)
//   2. join-ticket  "TK-000017" -> joins room ticket:TK-000017 ONLY if the user
//                   may see that ticket (Admin, creator, assigned Agent)
//   3. server emits "ticket-updated" to that room on a status change or new reply
//
// @Public(): the global JwtAuthGuard / RolesGuard are made for HTTP requests
// (they read the Authorization header). This gateway checks the token itself,
// in the handshake below, so nobody without a valid token ever gets in.
@Public()
@WebSocketGateway({
  cors: {
    origin: checkOrigin, // same allow-list as HTTP (CORS_ORIGINS in .env)
    credentials: true,
  },
})
export class TicketsGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger('TicketsGateway');

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  // PART 1: check the JWT on connect.
  // A socket.io "middleware" runs during the handshake, BEFORE the client is
  // connected. next(error) refuses the connection.
  afterInit(server: Server) {
    server.use((client, next) => {
      void this.authenticate(client)
        .then((user) => {
          client.data.user = user;
          next();
        })
        .catch(() => {
          this.logger.warn(`connection refused (${client.id}): missing or invalid token`);
          next(new Error('Invalid or expired token'));
        });
    });
  }

  handleConnection(client: Socket) {
    const user = client.data.user as AuthenticatedUser;

    // Personal room for the bell: "user:12". All tabs of user 12 are in it.
    // Safe: the id comes from the VERIFIED token, not from the client.
    void client.join(roomForUser(user.id));

    this.logger.log(`connected: ${user.username} (${user.role}) socket ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    const user = client.data.user as AuthenticatedUser | undefined;
    if (user) {
      this.logger.log(`disconnected: ${user.username} socket ${client.id}`);
    }
  }

  // PART 2: join a ticket room only if allowed to see the ticket.
  // The return value is the "ack" the client receives.
  @SubscribeMessage('join-ticket')
  async joinTicket(
    @ConnectedSocket() client: Socket,
    @MessageBody() ticketNumber: unknown,
  ) {
    const user = client.data.user as AuthenticatedUser;

    if (typeof ticketNumber !== 'string' || !TICKET_NUMBER.test(ticketNumber)) {
      return { ok: false, error: 'Send a ticket number like TK-000017' };
    }

    const ticket = await this.prisma.ticket.findUnique({
      where: { ticketNumber },
      select: { createdById: true, assignedToId: true },
    });

    if (!ticket) {
      return { ok: false, error: 'Ticket not found' };
    }

    if (!canViewTicket(ticket, user)) {
      this.logger.warn(`${user.username} may not join ${ticketNumber}`);
      return { ok: false, error: 'You cannot view this ticket' };
    }

    await client.join(roomFor(ticketNumber));
    this.logger.log(`${user.username} joined ${roomFor(ticketNumber)}`);
    return { ok: true, room: roomFor(ticketNumber) };
  }

  @SubscribeMessage('leave-ticket')
  async leaveTicket(
    @ConnectedSocket() client: Socket,
    @MessageBody() ticketNumber: unknown,
  ) {
    if (typeof ticketNumber !== 'string') {
      return { ok: false, error: 'Send a ticket number like TK-000017' };
    }

    await client.leave(roomFor(ticketNumber));
    return { ok: true };
  }

  // PART 3: called by TicketsService AFTER a change was saved.
  // Only sockets in this ticket's room receive it.
  emitTicketUpdated(event: TicketUpdatedEvent) {
    // server is only missing if the gateway never started (e.g. unit tests)
    this.server?.to(roomFor(event.ticketNumber)).emit('ticket-updated', event);
  }

  // Send something to ONE user (all of their open tabs), e.g. a new notification
  emitToUser(userId: number, event: string, data: unknown) {
    this.server?.to(roomForUser(userId)).emit(event, data);
  }

  // Same checks as the HTTP login token: signature (JWT_SECRET) and expiry
  private async authenticate(client: Socket): Promise<AuthenticatedUser> {
    const token: unknown = client.handshake.auth?.token;

    if (typeof token !== 'string' || token === '') {
      throw new Error('No token');
    }

    const payload = await this.jwt.verifyAsync<JwtPayload>(token);

    return {
      id: Number(payload.sub),
      sub: payload.sub,
      username: payload.username,
      role: payload.role,
    };
  }
}
