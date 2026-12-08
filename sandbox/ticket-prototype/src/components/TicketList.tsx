import { useEffect, useMemo, useState } from "react";
import type {
  Ticket,
  TicketDatesInput,
  TicketPriority,
  TicketStatus,
} from "../types/ticket";
import TicketRow from "./TicketRow";
import type { AgentsState } from "./AssignSelect";
import Icon from "./Icon";
import {
  getAgentNames,
  searchTickets,
  type AgentName,
  type TicketFilters,
} from "../services/api";
import FilterMenu, { type FilterField, type FilterKey } from "./FilterMenu";

type Props = {
  // Every ticket this role can see (used for the tab counts and the agent list)
  tickets: Ticket[];
  onSelect: (ticket: Ticket) => void;
  // Saves a ticket's From Date / To Date on the backend
  onUpdateDates: (ticketId: number, dates: TicketDatesInput) => Promise<string | null>;
  // Only passed for Admin: each row gets an assignment dropdown
  assignment?: {
    agentsState: AgentsState;
    onAssign: (ticketId: number, agentId: number | null) => Promise<string | null>;
  };
};

const STATUS_TABS: ("All" | TicketStatus)[] = [
  "All",
  "Open",
  "In Progress",
  "Waiting on Agent",
  "Waiting on User",
  "Waiting on Admin",
  "Closed",
];
const PRIORITIES: TicketPriority[] = ["Low", "Medium", "High"];

const EMPTY_FILTERS: TicketFilters = {};

// Wait this long after the last key press before calling the backend
const TYPING_DELAY_MS = 400;

function TicketList({ tickets, onSelect, onUpdateDates, assignment }: Props) {
  const [filters, setFilters] = useState<TicketFilters>(EMPTY_FILTERS);

  // What the backend sent back for the current filters
  const [results, setResults] = useState<Ticket[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Change one filter (an empty value removes it)
  const setFilter = <K extends keyof TicketFilters>(key: K, value: TicketFilters[K]) =>
    setFilters((previous) => ({ ...previous, [key]: value || undefined }));

  const clearFilters = () => setFilters(EMPTY_FILTERS);

  // Every time a filter changes, ask the backend for the matching tickets.
  // `tickets` is listed so the list reloads after an assign / status / date change.
  useEffect(() => {
    let cancelled = false;

    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);

      searchTickets(filters)
        .then(({ tickets: found }) => {
          if (!cancelled) setResults(found);
        })
        .catch((err) => {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : "Could not load tickets.");
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, TYPING_DELAY_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [filters, tickets]);

  // Every role: load EVERY agent from the database (GET /users/agents),
  // including inactive ones, so old tickets can still be filtered by them.
  const [allAgents, setAllAgents] = useState<AgentName[]>([]);

  useEffect(() => {
    let cancelled = false;

    getAgentNames()
      .then((agents) => {
        if (!cancelled) setAllAgents(agents);
      })
      .catch((err) => console.error("Load agents for filter error:", err));

    return () => {
      cancelled = true;
    };
  }, []);

  // Agents for the "Assigned To" filter:
  // every agent from the database + any agent seen on a ticket (just in case)
  const agentOptions = useMemo(() => {
    const byId = new Map<number, string>();
    for (const agent of allAgents) {
      byId.set(agent.id, agent.isActive === false ? `${agent.name} (inactive)` : agent.name);
    }
    for (const ticket of tickets) {
      if (ticket.assignedToId !== null && !byId.has(ticket.assignedToId)) {
        byId.set(ticket.assignedToId, ticket.assignedTo);
      }
    }
    return [...byId].sort((a, b) => a[1].localeCompare(b[1]));
  }, [allAgents, tickets]);

  // The choices in the Filter menu, in the same order as the table columns
  const filterFields: FilterField[] = [
    { key: "ticketNumber", label: "ID", type: "text", placeholder: "e.g. TK-000002" },
    { key: "title", label: "Title", type: "text", placeholder: "e.g. laptop" },
    {
      key: "priority",
      label: "Priority",
      type: "options",
      options: PRIORITIES.map((p) => ({ value: p, label: p })),
    },
    {
      key: "status",
      label: "Status",
      type: "options",
      options: STATUS_TABS.slice(1).map((s) => ({ value: s, label: s })),
    },
    { key: "fromDate", label: "From Date", type: "date" },
    { key: "toDate", label: "To Date", type: "date" },
    {
      key: "assignedTo",
      label: "Assigned To",
      type: "options",
      options: [
        { value: "unassigned", label: "Unassigned" },
        ...agentOptions.map(([id, name]) => ({ value: String(id), label: name })),
      ],
    },
  ];

  // Text shown on a filter tag, e.g. "Status: Open", "From Date: 25-11-2026"
  const tagText = (field: FilterField, value: string) => {
    if (field.type === "date") return value.split("-").reverse().join("-");
    if (field.type === "options") {
      return field.options?.find((o) => o.value === value)?.label ?? value;
    }
    return value;
  };

  const activeFields = filterFields.filter((f) => filters[f.key]);

  // Tab counts are for all tickets this role can see
  const countFor = (tab: "All" | TicketStatus) =>
    tab === "All" ? tickets.length : tickets.filter((t) => t.status === tab).length;

  // Until the first backend answer arrives, show the tickets we already have
  const visible = results ?? tickets;

  return (
    <div className="card card-flush">
      <div className="toolbar">
        <div className="segmented">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              className={(filters.status ?? "All") === tab ? "active" : ""}
              onClick={() => setFilter("status", tab === "All" ? undefined : tab)}
            >
              {tab}
              <span className="segmented-count">{countFor(tab)}</span>
            </button>
          ))}
        </div>

        <div className="toolbar-right">
          <label className="search">
            <Icon name="search" size={16} />
            <input
              type="search"
              placeholder="Search by title, ID or agent"
              value={filters.search ?? ""}
              onChange={(e) => setFilter("search", e.target.value)}
            />
          </label>

          <FilterMenu
            fields={filterFields}
            filters={filters}
            onChange={(key: FilterKey, value) =>
              setFilters((previous) => ({ ...previous, [key]: value }))
            }
          />
        </div>
      </div>

      {/* The filters in use, as tags. Click x to remove one. */}
      {activeFields.length > 0 && (
        <div className="filter-tags">
          {activeFields.map((field) => (
            <span className="filter-tag" key={field.key}>
              {field.label}: <strong>{tagText(field, filters[field.key] as string)}</strong>
              <button
                type="button"
                aria-label={`Remove ${field.label} filter`}
                onClick={() => setFilter(field.key, undefined)}
              >
                ×
              </button>
            </span>
          ))}
          <button type="button" className="filter-clear" onClick={clearFilters}>
            Clear all
          </button>
        </div>
      )}

      {error && (
        <p className="date-error" role="alert">
          {error}
        </p>
      )}

      {visible.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon">
            <Icon name="inbox" size={24} />
          </span>
          <p className="empty-title">{loading ? "Loading tickets…" : "No tickets found"}</p>
          {!loading && (
            <p className="text-muted">
              {tickets.length === 0
                ? "Tickets will show up here once they are created."
                : "No tickets match these filters. Try changing or clearing them."}
            </p>
          )}
        </div>
      ) : (
        <div className={`table-container${loading ? " is-loading" : ""}`}>
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Title</th>
                <th>Priority</th>
                <th>Status</th>
                <th>From Date</th>
                <th>To Date</th>
                <th>Assigned To</th>
                <th aria-label="Actions" />
              </tr>
            </thead>

            <tbody>
              {visible.map((ticket) => (
                <TicketRow
                  key={ticket.id}
                  ticket={ticket}
                  onSelect={onSelect}
                  onUpdateDates={onUpdateDates}
                  assignment={assignment}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default TicketList;
