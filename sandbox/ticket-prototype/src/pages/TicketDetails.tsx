import { useEffect, useRef, useState } from "react";
import type { Ticket, TicketReply, TicketStatus, UserRole } from "../types/ticket";
import { getTicketWithReplies } from "../services/api";
import { getSocket } from "../services/socket";
import { PriorityBadge, StatusBadge } from "../components/StatusBadge";
import AssignSelect, { type AgentsState } from "../components/AssignSelect";
import StatusSelect from "../components/StatusSelect";
import { Person } from "../components/Avatar";
import Icon from "../components/Icon";
import Conversation from "../components/Conversation";
import Attachments from "../components/Attachments";
import { useAppSelector } from "../store/hooks";
import { selectCurrentUser } from "../store/authSlice";

type Props = {
  ticket: Ticket;
  role: UserRole;
  onUpdateStatus: (id: number, status: TicketStatus) => Promise<string | null>;
  agentsState: AgentsState;
  onAssign: (ticketId: number, agentId: number | null) => Promise<string | null>;
  // Called after a reply, with the ticket's new status
  onTicketChange: (ticket: Ticket) => void;
  onBack: () => void;
};

function TicketDetails({
  ticket,
  role,
  onUpdateStatus,
  agentsState,
  onAssign,
  onTicketChange,
  onBack,
}: Props) {
  const currentUserId = useAppSelector(selectCurrentUser)?.id;

  // Replies loaded after a live update (null = Conversation loads its own)
  const [liveReplies, setLiveReplies] = useState<TicketReply[] | null>(null);

  // Keep the latest onTicketChange without re-running the effect below
  const onTicketChangeRef = useRef(onTicketChange);
  useEffect(() => {
    onTicketChangeRef.current = onTicketChange;
  });

  // LIVE UPDATES: join this ticket's socket room; when the server says
  // "ticket-updated" (someone changed the status or replied), load the
  // ticket again and show it - no page refresh needed.
  useEffect(() => {
    const socket = getSocket();
    const ticketNumber = ticket.ticketNumber;
    let active = true;

    // Join now, and again after a reconnect (rooms are lost on disconnect)
    const join = () => socket.emit("join-ticket", ticketNumber);
    if (socket.connected) join();
    socket.on("connect", join);

    const onUpdated = (event: { ticketNumber: string }) => {
      if (event.ticketNumber !== ticketNumber) return;
      getTicketWithReplies(ticketNumber)
        .then(({ ticket: fresh, replies }) => {
          if (!active) return;
          onTicketChangeRef.current(fresh); // status badge, details, ticket list
          setLiveReplies(replies); // conversation
        })
        .catch(() => undefined); // keep showing what we have
    };
    socket.on("ticket-updated", onUpdated);

    // Leaving the page: leave the room and remove OUR listeners only
    return () => {
      active = false;
      socket.emit("leave-ticket", ticketNumber);
      socket.off("connect", join);
      socket.off("ticket-updated", onUpdated);
      setLiveReplies(null);
    };
  }, [ticket.ticketNumber]);
  // Same rule as the backend: Admin, or the Agent assigned to this ticket
  const canUpdateStatus =
    role === "Admin" ||
    (role === "Agent" && ticket.assignedToId === currentUserId);

  return (
    <section>
      <button className="btn btn-link" onClick={onBack}>
        <Icon name="back" size={16} /> Back to tickets
      </button>

      <div className="page-header">
        <div>
          <p className="ticket-id">{ticket.ticketNumber}</p>
          <h1>{ticket.title}</h1>
        </div>
        <div className="header-badges">
          <StatusBadge status={ticket.status} />
          <PriorityBadge priority={ticket.priority} />
        </div>
      </div>

      <div className="details-layout">
        <div className="details-main">
          <div className="card">
            <h3 className="card-title">Description</h3>
            <p className="description">{ticket.description}</p>
          </div>

          <Attachments ticket={ticket} />

          <Conversation
            ticket={ticket}
            onTicketChange={onTicketChange}
            liveReplies={liveReplies}
          />
        </div>

        <aside className="card details-side">
          <h3 className="card-title">Details</h3>

          <dl className="meta-list">
            <div>
              <dt>Status</dt>
              <dd>
                {canUpdateStatus ? (
                  <StatusSelect ticket={ticket} onUpdateStatus={onUpdateStatus} />
                ) : (
                  <StatusBadge status={ticket.status} />
                )}
              </dd>
            </div>

            <div>
              <dt>Assigned to</dt>
              <dd>
                {role === "Admin" ? (
                  <AssignSelect ticket={ticket} agentsState={agentsState} onAssign={onAssign} />
                ) : (
                  <Person name={ticket.assignedTo} empty={ticket.assignedToId === null} />
                )}
              </dd>
            </div>

            <div>
              <dt>Priority</dt>
              <dd><PriorityBadge priority={ticket.priority} /></dd>
            </div>

            {ticket.category && (
              <div>
                <dt>Category</dt>
                <dd><span className="tag">{ticket.category}</span></dd>
              </div>
            )}

            <div>
              <dt>Created by</dt>
              <dd><Person name={ticket.createdBy} /></dd>
            </div>

            <div>
              <dt>Created on</dt>
              <dd>{ticket.createdAt}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </section>
  );
}

export default TicketDetails;
