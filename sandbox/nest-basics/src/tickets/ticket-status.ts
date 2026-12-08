import { BadRequestException } from '@nestjs/common';

import { TicketStatus } from './ticket-status.enum.js';

// Status rules for replies. Pure functions (no database), so they are easy to test.
//
//   User replies                        -> WAITING_ON_AGENT
//   Admin replies                       -> WAITING_ON_AGENT
//   Agent replies, last message by User  -> WAITING_ON_USER
//   Agent replies, last message by Admin -> WAITING_ON_ADMIN
//   Anyone, ticket CLOSED               -> 400 Bad Request

// Who the agent is answering
export type AgentAnswering = 'User' | 'Admin';

// Nobody can reply once a ticket is closed
function assertNotClosed(current: TicketStatus) {
  if (current === TicketStatus.CLOSED) {
    throw new BadRequestException('Cannot reply to a closed ticket');
  }
}

// A User or an Admin replied -> it's the agent's turn
export function statusAfterCustomerReply(current: TicketStatus): TicketStatus {
  assertNotClosed(current);
  return TicketStatus.WAITING_ON_AGENT;
}

// The agent replied -> it's the turn of whoever the agent is answering
export function statusAfterAgentReply(
  current: TicketStatus,
  answering: AgentAnswering,
): TicketStatus {
  assertNotClosed(current);
  return answering === 'Admin'
    ? TicketStatus.WAITING_ON_ADMIN
    : TicketStatus.WAITING_ON_USER;
}
