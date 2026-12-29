
export type UserRole = "Admin" | "Agent" | "User";

export type TicketStatus =
  | "Open"
  | "In Progress"
  | "Waiting on Agent" // a User or Admin replied -> agent's turn
  | "Waiting on User" // the agent answered a User -> user's turn
  | "Waiting on Admin" // the agent answered an Admin -> admin's turn
  | "Closed";

// One message in a ticket's conversation
export type TicketReply = {
  id: number;
  message: string;
  authorName: string;
  authorRole: UserRole;
  createdAt: string; // ISO date-time from the backend
};

// A file attached to a ticket (the file itself is downloaded via the API)
export type TicketAttachment = {
  id: number;
  originalName: string; // "photo.jpg"
  mimeType: string; // "image/jpeg"
  size: number; // bytes
  createdAt: string;
  uploadedBy: string; // name of who uploaded it
  uploadedById: number; // used to show "Delete" only to the uploader (and Admin)
};

export type TicketPriority = "Low" | "Medium" | "High";

export type Ticket = {
  id: number;                  // real database id (used for API calls and links)
  ticketNo: number;            // number shown on screen: 1, 2, 3... with no gaps
  ticketNumber: string;        // ticket number saved in the database, e.g. TK-000001
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  assignedTo: string;          // agent's name, or "Unassigned"
  assignedToId: number | null; // null when the ticket is unassigned
  createdBy: string;
  createdAt: string;           // date the ticket was created
  updatedAt: string;           // date the ticket was last changed
  fromDate: string | null;     // work period start, "YYYY-MM-DD" (null = not set)
  toDate: string | null;       // work period end, "YYYY-MM-DD" (null = not set)
  category?: string;
};

export type Category = {
  id: number;
  name: string;
};

// What PATCH /api/tickets/:ticketNumber/dates accepts.
// Only the date that changed is sent; null clears it.
export type TicketDatesInput = {
  fromDate?: string | null;
  toDate?: string | null;
};

// What the Create Ticket form sends to POST /api/tickets.
// (Assigning an agent is a separate Admin action: PATCH /tickets/:id/assign)
export type CreateTicketInput = {
  title: string;
  description: string;
  priority: TicketPriority;
  categoryId: number;
};

// A user as returned by the backend (GET/POST /api/users).
// The password is never sent back to the frontend.
export type ManagedUser = {
  id: number;
  name: string;
  username: string;
  email: string;
  role: UserRole;
  isActive?: boolean;
};

// What the "Create Agent / User" form sends to POST /api/users.
export type CreateUserInput = {
  name: string;
  username: string;
  email: string;
  password: string;
  role: "Agent" | "User";
};

// What the Edit form sends to PUT /api/users/:id.
// Every field is optional: only the changed fields are sent.
export type UpdateUserInput = Partial<CreateUserInput>;

// ---------- Audit log (GET /api/audit-logs, Admin only) ----------

export type AuditAction = "CREATE" | "UPDATE" | "DELETE";

// One row of the audit trail, exactly as the backend sends it
export type AuditLog = {
  id: number;
  userId: number | null;
  userName: string | null;
  action: AuditAction;
  method: string;          // POST / PUT / PATCH / DELETE
  path: string;            // e.g. /api/tickets/TK-000016/status
  entity: string;          // Ticket / User / Category / Attachment
  entityId: string | null; // e.g. TK-000016 or "36"
  before: unknown;         // the record BEFORE the change (null for a create)
  after: unknown;          // the answer AFTER the change
  statusCode: number;
  createdAt: string;       // ISO date
};

// One page of logs + how many there are in total
export type AuditLogPage = {
  items: AuditLog[];
  total: number;
  page: number;
  limit: number;
};

// Filters for GET /api/audit-logs (undefined = no filter)
export type AuditLogFilters = {
  userId?: number;
  action?: AuditAction;
  from?: string; // YYYY-MM-DD
  to?: string;   // YYYY-MM-DD
  page?: number;
  limit?: number;
};

// ---------- Dashboard (GET /api/dashboard, Admin only) ----------

// A period of whole days, e.g. { from: "2026-12-02", to: "2026-12-08" }
export type DateRange = { from: string; to: string };

// What GET /api/dashboard?from=&to= returns (numbers for tickets CREATED in the period)
export type DashboardStats = {
  from: string;
  to: string;
  totalTickets: number;
  byStatus: Record<string, number>;   // { OPEN: 9, IN_PROGRESS: 3, ..., CLOSED: 6 }
  byPriority: Record<string, number>; // { LOW: 5, MEDIUM: 11, HIGH: 2 }
  perDay: { date: string; count: number }[]; // one entry per day, from -> to
  avgResolution: { hours: number | null; closedTickets: number };
  generatedAt: string;
};

// ---------- Notifications (the bell) ----------

// One bell item, as GET /api/notifications and the socket "notification" event send it
export type AppNotification = {
  id: number;
  type: 'status' | 'reply' | 'auto-close';
  message: string;         // "abc changed TK-000017 to In Progress"
  readAt: string | null;   // null = unread
  createdAt: string;
  ticketId: number;        // used for the link /tickets/:id
  ticketNumber: string;
};

// ---------- Auto-close job monitor (GET /jobs/auto-close) ----------

export type AutoCloseRun = {
  id: number;
  trigger: 'cron' | 'manual';   // the 15-min timer, or an Admin's "Run now"
  startedAt: string;
  finishedAt: string | null;    // null = still running
  closedCount: number;          // Admin: all; User/Agent: only their tickets
  tickets: { id: number; ticketNumber: string; previousStatus: string }[];
  failed: boolean;
  error: string | null;         // Admin only
};

export type AutoCloseMonitor = {
  settings: {
    checkEveryMinutes: number;  // 15
    closeAfterMinutes: number;  // e.g. 30
    closeAfterText: string;     // "30 minute(s)"
    statuses: string[];         // ["WAITING_ON_USER", "WAITING_ON_ADMIN"]
  };
  nextRunAt: string | null;
  scope: 'all' | 'mine';
  runs: AutoCloseRun[];         // newest first (max 20)
};

export type NotificationList = {
  items: AppNotification[]; // newest first (max 20)
  unreadCount: number;
};
