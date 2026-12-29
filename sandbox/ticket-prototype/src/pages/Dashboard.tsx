import type { Ticket, TicketStatus, UserRole } from "../types/ticket";
import { PriorityBadge, StatusBadge } from "../components/StatusBadge";
import { Person } from "../components/Avatar";
import Icon, { type IconName } from "../components/Icon";
import LiveDashboard from "../components/LiveDashboard";

type Props = {
  tickets: Ticket[];
  role: UserRole;
  onSelect: (ticket: Ticket) => void;
};

// Each board column can hold more than one status.
// "In Progress" also holds the two "Waiting on..." statuses from replies.
const COLUMNS: { title: string; statuses: TicketStatus[]; icon: IconName; tone: string }[] = [
  { title: "Open", statuses: ["Open"], icon: "open", tone: "info" },
  {
    title: "In Progress",
    statuses: ["In Progress", "Waiting on Agent", "Waiting on User", "Waiting on Admin"],
    icon: "progress",
    tone: "warning",
  },
  { title: "Closed", statuses: ["Closed"], icon: "closed", tone: "success" },
];

function Dashboard({ tickets, role, onSelect }: Props) {
  // Admin: live numbers from GET /api/dashboard (all tickets, with a date filter).
  // User / Agent: the API is Admin-only, so they keep the cards counted from
  // the tickets they can see.
  const isAdmin = role === "Admin";

  const inColumn = (statuses: TicketStatus[]) =>
    tickets.filter((t) => statuses.includes(t.status));

  const stats: { label: string; value: number; icon: IconName; tone: string }[] = [
    { label: "Total Tickets", value: tickets.length, icon: "ticket", tone: "primary" },
    ...COLUMNS.map((c) => ({
      label: c.title,
      value: inColumn(c.statuses).length,
      icon: c.icon,
      tone: c.tone,
    })),
  ];

  return (
    <section>
      <div className="page-header">
        <div>
          <h1>Dashboard</h1>
          <p className="page-subtitle">
            {isAdmin
              ? "Live ticket numbers for the dates you pick."
              : "An overview of every ticket you can see."}
          </p>
        </div>
      </div>

      {isAdmin ? (
        <LiveDashboard />
      ) : (
        <div className="stat-grid">
          {stats.map((stat) => (
            <div className="stat-card" key={stat.label}>
              <span className={`stat-icon tone-${stat.tone}`}>
                <Icon name={stat.icon} size={20} />
              </span>
              <div>
                <p className="stat-label">{stat.label}</p>
                <p className="stat-value">{stat.value}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {isAdmin && <h2 className="board-heading">All tickets by status</h2>}

      <div className="board">
        {COLUMNS.map((column) => {
          const columnTickets = inColumn(column.statuses);

          return (
            <div className="board-column" key={column.title}>
              <div className="board-column-header">
                <span className={`column-dot tone-${column.tone}`} />
                <h3>{column.title}</h3>
                <span className="count-pill">{columnTickets.length}</span>
              </div>

              {columnTickets.length === 0 ? (
                <div className="board-empty">No tickets here</div>
              ) : (
                columnTickets.map((ticket) => (
                  <button
                    type="button"
                    className="board-card"
                    key={ticket.id}
                    onClick={() => onSelect(ticket)}
                  >
                    <div className="board-card-top">
                      <span className="ticket-id">{ticket.ticketNumber}</span>
                      <PriorityBadge priority={ticket.priority} />
                    </div>
                    <p className="board-card-title">{ticket.title}</p>
                    {/* Show which "Waiting on..." it is inside the In Progress column */}
                    {ticket.status.startsWith("Waiting") && <StatusBadge status={ticket.status} />}
                    {ticket.category && <span className="tag">{ticket.category}</span>}
                    <div className="board-card-footer">
                      <Person
                        name={ticket.assignedTo}
                        empty={ticket.assignedToId === null}
                      />
                      <span className="text-subtle">{ticket.createdAt}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default Dashboard;
