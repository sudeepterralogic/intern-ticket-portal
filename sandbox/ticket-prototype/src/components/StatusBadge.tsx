import type { TicketPriority, TicketStatus, UserRole } from "../types/ticket";

// "Waiting on Agent" -> "waiting-on-agent" (replaces EVERY space)
const toClass = (value: string) => value.toLowerCase().replace(/\s+/g, "-");

export function StatusBadge({ status }: { status: TicketStatus }) {
  return (
    <span className={`badge status-${toClass(status)}`}>
      <span className="badge-dot" />
      {status}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: TicketPriority }) {
  return <span className={`badge priority-${toClass(priority)}`}>{priority}</span>;
}

export function RoleBadge({ role }: { role: UserRole }) {
  return <span className={`badge role-${toClass(role)}`}>{role}</span>;
}

export function UserStatusBadge({ active }: { active: boolean }) {
  return (
    <span className={`badge ${active ? "status-active" : "status-inactive"}`}>
      <span className="badge-dot" />
      {active ? "Active" : "Inactive"}
    </span>
  );
}

export default StatusBadge;
