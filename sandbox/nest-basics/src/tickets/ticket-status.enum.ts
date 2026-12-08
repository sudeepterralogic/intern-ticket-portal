export enum TicketStatus {
  OPEN = 'OPEN',
  IN_PROGRESS = 'IN_PROGRESS',
  WAITING_ON_AGENT = 'WAITING_ON_AGENT', // a User or Admin replied -> agent's turn
  WAITING_ON_USER = 'WAITING_ON_USER', // the agent answered a User -> user's turn
  WAITING_ON_ADMIN = 'WAITING_ON_ADMIN', // the agent answered an Admin -> admin's turn
  CLOSED = 'CLOSED',
}
