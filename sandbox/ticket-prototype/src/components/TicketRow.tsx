import type { Ticket, TicketDatesInput } from "../types/ticket";
import { PriorityBadge, StatusBadge } from "./StatusBadge";
import AssignSelect, { type AgentsState } from "./AssignSelect";
import { Person } from "./Avatar";
import Icon from "./Icon";
import DateCell from "./DateCell";

type Props = {
  ticket: Ticket;
  onSelect: (ticket: Ticket) => void;
  // Saves this ticket's From Date / To Date on the backend
  onUpdateDates: (ticketId: number, dates: TicketDatesInput) => Promise<string | null>;
  // Only passed for Admin: shows a dropdown instead of the agent's name
  assignment?: {
    agentsState: AgentsState;
    onAssign: (ticketId: number, agentId: number | null) => Promise<string | null>;
  };
};

function TicketRow({ ticket, onSelect, onUpdateDates, assignment }: Props) {
  return (
    <tr>
      <td className="ticket-id">{ticket.ticketNumber}</td>
      <td>
        <p className="cell-title">{ticket.title}</p>
        <p className="cell-sub">
          {ticket.category ? `${ticket.category} · ` : ""}by {ticket.createdBy} · {ticket.createdAt}
        </p>
      </td>
      <td><PriorityBadge priority={ticket.priority} /></td>
      <td><StatusBadge status={ticket.status} /></td>
      <td>
        <DateCell
          label={`From Date for ${ticket.ticketNumber}`}
          value={ticket.fromDate}
          max={ticket.toDate}
          onSave={(fromDate) => onUpdateDates(ticket.id, { fromDate })}
        />
      </td>
      <td>
        <DateCell
          label={`To Date for ${ticket.ticketNumber}`}
          value={ticket.toDate}
          min={ticket.fromDate}
          onSave={(toDate) => onUpdateDates(ticket.id, { toDate })}
        />
      </td>
      <td>
        {assignment ? (
          <AssignSelect
            ticket={ticket}
            agentsState={assignment.agentsState}
            onAssign={assignment.onAssign}
          />
        ) : (
          <Person name={ticket.assignedTo} empty={ticket.assignedToId === null} />
        )}
      </td>
      <td className="cell-action">
        <button className="btn btn-ghost btn-sm" onClick={() => onSelect(ticket)}>
          View <Icon name="arrow" size={14} />
        </button>
      </td>
    </tr>
  );
}

export default TicketRow;
