import { UserRole } from '../users/user-role.enum.js';

// WHO CAN SEE A TICKET (one rule, used by the HTTP routes AND the socket gateway):
//   Admin                 -> every ticket
//   the ticket's creator  -> yes
//   the assigned Agent    -> yes
//   anyone else           -> no
export function canViewTicket(
  ticket: { createdById: number; assignedToId: number | null },
  user: { id: number; role: UserRole },
): boolean {
  const isAdmin = user.role === UserRole.ADMIN;

  const isCreator = ticket.createdById === user.id;

  const isAssignedAgent =
    user.role === UserRole.AGENT && ticket.assignedToId === user.id;

  return isAdmin || isCreator || isAssignedAgent;
}
