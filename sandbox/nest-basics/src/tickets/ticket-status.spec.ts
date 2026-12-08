import { BadRequestException } from '@nestjs/common';

import { TicketStatus } from './ticket-status.enum.js';
import {
  statusAfterAgentReply,
  statusAfterCustomerReply,
} from './ticket-status.js';

// Every status where a reply is still allowed
const OPEN_STATES = [
  TicketStatus.OPEN,
  TicketStatus.IN_PROGRESS,
  TicketStatus.WAITING_ON_AGENT,
  TicketStatus.WAITING_ON_USER,
  TicketStatus.WAITING_ON_ADMIN,
];

// Used for User AND Admin replies
describe('statusAfterCustomerReply (User or Admin replies)', () => {
  it.each(OPEN_STATES)('%s -> WAITING_ON_AGENT', (current) => {
    expect(statusAfterCustomerReply(current)).toBe(
      TicketStatus.WAITING_ON_AGENT,
    );
  });

  it('throws 400 on a CLOSED ticket', () => {
    expect(() => statusAfterCustomerReply(TicketStatus.CLOSED)).toThrow(
      BadRequestException,
    );
    expect(() => statusAfterCustomerReply(TicketStatus.CLOSED)).toThrow(
      'Cannot reply to a closed ticket',
    );
  });
});

describe('statusAfterAgentReply', () => {
  it.each(OPEN_STATES)('%s, answering a User -> WAITING_ON_USER', (current) => {
    expect(statusAfterAgentReply(current, 'User')).toBe(
      TicketStatus.WAITING_ON_USER,
    );
  });

  it.each(OPEN_STATES)('%s, answering an Admin -> WAITING_ON_ADMIN', (current) => {
    expect(statusAfterAgentReply(current, 'Admin')).toBe(
      TicketStatus.WAITING_ON_ADMIN,
    );
  });

  it.each(['User', 'Admin'] as const)(
    'throws 400 on a CLOSED ticket (answering %s)',
    (answering) => {
      expect(() =>
        statusAfterAgentReply(TicketStatus.CLOSED, answering),
      ).toThrow(BadRequestException);
    },
  );
});
