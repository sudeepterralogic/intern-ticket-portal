
import type {
  AuditLogFilters,
  AuditLogPage,
  AutoCloseMonitor,
  DashboardStats,
  DateRange,
  Category,
  CreateTicketInput,
  CreateUserInput,
  ManagedUser,
  NotificationList,
  Ticket,
  TicketAttachment,
  TicketDatesInput,
  TicketPriority,
  TicketReply,
  TicketStatus,
  UpdateUserInput,
  UserRole,
} from '../types/ticket';

import {
  http,
  refreshAccessToken,
  setAccessToken,
  type LoginResponse,
} from './http';

// All API calls of the app. Each function uses the shared axios instance
// (services/http.ts), which attaches the token, refreshes it on 401 and
// turns every failure into an ApiError { status, message }.
//
// Components must NOT import axios; they dispatch Redux thunks (store/)
// or, for data not in the store yet (tickets, categories), call these.

export type { LoginResponse };

// ---------- Auth ----------

// POST /auth/login -> access token in the body, refresh token set as a cookie
export async function loginUser(username: string, password: string): Promise<LoginResponse> {
  const { data } = await http.post<LoginResponse>('/auth/login', { username, password });
  setAccessToken(data.access_token);
  return data;
}

// POST /auth/refresh -> new access token from the cookie, or null if not logged in
export function refreshSession(): Promise<LoginResponse | null> {
  return refreshAccessToken();
}

// POST /auth/logout -> server revokes the refresh token and clears the cookie
export async function logoutUser(): Promise<void> {
  setAccessToken(null);
  await http.post('/auth/logout').catch(() => undefined);
}

// ---------- Tickets ----------

// The backend uses enum values (OPEN, MEDIUM...), the UI uses labels (Open, Medium...)
const STATUS_LABELS: Record<string, TicketStatus> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In Progress',
  WAITING_ON_AGENT: 'Waiting on Agent',
  WAITING_ON_USER: 'Waiting on User',
  WAITING_ON_ADMIN: 'Waiting on Admin',
  CLOSED: 'Closed',
};

const STATUS_TO_API: Record<TicketStatus, string> = {
  Open: 'OPEN',
  'In Progress': 'IN_PROGRESS',
  'Waiting on Agent': 'WAITING_ON_AGENT',
  'Waiting on User': 'WAITING_ON_USER',
  'Waiting on Admin': 'WAITING_ON_ADMIN',
  Closed: 'CLOSED',
};

const PRIORITY_TO_API: Record<TicketPriority, string> = {
  Low: 'LOW',
  Medium: 'MEDIUM',
  High: 'HIGH',
};

const PRIORITY_LABELS: Record<string, TicketPriority> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
};

// A ticket exactly as the backend returns it
type ApiTicket = {
  id: number;
  ticketNo: number;
  ticketNumber: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  createdAt: string;
  updatedAt: string;
  fromDate: string | null; // e.g. "2026-11-25T00:00:00.000Z"
  toDate: string | null;
  createdBy: { id: number; name: string; email: string };
  assignedTo: { id: number; name: string; email: string } | null;
  category: Category | null;
  // Only sent for ONE ticket (GET /tickets/:ticketNumber and replies)
  replies?: ApiReply[];
  // Only sent for ONE ticket too (file names; the files come from /attachments/:id)
  attachments?: ApiAttachment[];
};

// A reply exactly as the backend returns it
type ApiReply = {
  id: number;
  message: string;
  createdAt: string;
  author: { id: number; name: string; role: UserRole };
};

function toReply(r: ApiReply): TicketReply {
  return {
    id: r.id,
    message: r.message,
    authorName: r.author.name,
    authorRole: r.author.role,
    createdAt: r.createdAt,
  };
}

// An attachment exactly as the backend returns it
type ApiAttachment = {
  id: number;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
  uploadedBy: { id: number; name: string; role: UserRole };
};

function toAttachment(a: ApiAttachment): TicketAttachment {
  return {
    id: a.id,
    originalName: a.originalName,
    mimeType: a.mimeType,
    size: a.size,
    createdAt: a.createdAt,
    uploadedBy: a.uploadedBy.name,
    uploadedById: a.uploadedBy.id,
  };
}

function toTicket(t: ApiTicket): Ticket {
  return {
    id: t.id,
    ticketNo: t.ticketNo,
    ticketNumber: t.ticketNumber,
    title: t.title,
    description: t.description,
    status: STATUS_LABELS[t.status] ?? 'Open',
    priority: PRIORITY_LABELS[t.priority] ?? 'Medium',
    assignedTo: t.assignedTo?.name ?? 'Unassigned',
    assignedToId: t.assignedTo?.id ?? null,
    createdBy: t.createdBy.name,
    createdAt: new Date(t.createdAt).toLocaleDateString(),
    updatedAt: new Date(t.updatedAt).toLocaleDateString(),
    // Keep only "YYYY-MM-DD" - that is what <input type="date"> uses
    fromDate: t.fromDate ? t.fromDate.slice(0, 10) : null,
    toDate: t.toDate ? t.toDate.slice(0, 10) : null,
    category: t.category?.name,
  };
}

// GET /tickets returns one page: { items, total, page, limit }
type TicketPage = {
  items: ApiTicket[];
  total: number;
  page: number;
  limit: number;
};

// GET /tickets -> the backend already filters by role
// (User: own tickets, Agent: assigned tickets, Admin: all)
// Asks for the biggest page (100) so the list shows every ticket for now.
export async function getTickets(): Promise<Ticket[]> {
  const { data } = await http.get<TicketPage>('/tickets', {
    params: { limit: 100 },
  });
  return data.items.map(toTicket);
}

// The filters on the All Tickets page. Empty values are not sent.
export type TicketFilters = {
  search?: string;
  ticketNumber?: string;
  title?: string;
  status?: TicketStatus;
  priority?: TicketPriority;
  fromDate?: string; // YYYY-MM-DD
  toDate?: string; // YYYY-MM-DD
  assignedTo?: string; // agent id, or "unassigned"
};

// GET /tickets?ticketNumber=&title=&status=&priority=&fromDate=&toDate=&assignedTo=&search=
// The backend does all the filtering and returns the matching tickets.
export async function searchTickets(
  filters: TicketFilters,
): Promise<{ tickets: Ticket[]; total: number }> {
  const { data } = await http.get<TicketPage>('/tickets', {
    params: {
      search: filters.search?.trim() || undefined,
      ticketNumber: filters.ticketNumber?.trim() || undefined,
      title: filters.title?.trim() || undefined,
      status: filters.status ? STATUS_TO_API[filters.status] : undefined,
      priority: filters.priority ? PRIORITY_TO_API[filters.priority] : undefined,
      fromDate: filters.fromDate || undefined,
      toDate: filters.toDate || undefined,
      assignedTo: filters.assignedTo || undefined,
      limit: 100,
    },
  });
  return { tickets: data.items.map(toTicket), total: data.total };
}

// POST /tickets -> creates the ticket for the logged-in user
export async function createTicket(input: CreateTicketInput): Promise<Ticket> {
  const { data } = await http.post<ApiTicket>('/tickets', {
    title: input.title,
    description: input.description,
    category: input.categoryId,
    priority: PRIORITY_TO_API[input.priority],
  });
  return toTicket(data);
}

// PATCH /tickets/:ticketNumber/assign (Admin only) -> null unassigns the ticket.
// Returns the updated ticket, including the assigned agent's name.
export async function assignTicket(
  ticketNumber: string,
  assignedToId: number | null,
): Promise<Ticket> {
  const { data } = await http.patch<ApiTicket>(`/tickets/${ticketNumber}/assign`, {
    assignedTo: assignedToId,
  });
  return toTicket(data);
}

// PATCH /tickets/:ticketNumber/status (Admin, or the Agent the ticket is assigned to).
// Returns the updated ticket.
export async function updateTicketStatus(
  ticketNumber: string,
  status: TicketStatus,
): Promise<Ticket> {
  const { data } = await http.patch<ApiTicket>(`/tickets/${ticketNumber}/status`, {
    status: STATUS_TO_API[status],
  });
  return toTicket(data);
}

// PATCH /tickets/:ticketNumber/dates -> saves the ticket's From Date / To Date.
// Returns the updated ticket.
export async function updateTicketDates(
  ticketNumber: string,
  dates: TicketDatesInput,
): Promise<Ticket> {
  const { data } = await http.patch<ApiTicket>(`/tickets/${ticketNumber}/dates`, dates);
  return toTicket(data);
}

// ---------- Replies (the conversation on a ticket) ----------

export type TicketWithReplies = {
  ticket: Ticket;
  replies: TicketReply[];
  attachments: TicketAttachment[];
};

function toTicketWithReplies(data: ApiTicket): TicketWithReplies {
  return {
    ticket: toTicket(data),
    replies: (data.replies ?? []).map(toReply),
    attachments: (data.attachments ?? []).map(toAttachment),
  };
}

// GET /tickets/:ticketNumber -> the ticket, its replies and its attachments (oldest first)
export async function getTicketWithReplies(ticketNumber: string): Promise<TicketWithReplies> {
  const { data } = await http.get<ApiTicket>(`/tickets/${ticketNumber}`);
  return toTicketWithReplies(data);
}

// POST /tickets/:ticketNumber/replies -> saves the reply; the backend also
// moves the status: User/Admin reply -> Waiting on Agent;
// Agent reply -> Waiting on User or Waiting on Admin (whoever wrote last)
export async function replyToTicket(
  ticketNumber: string,
  message: string,
): Promise<TicketWithReplies> {
  const { data } = await http.post<ApiTicket>(`/tickets/${ticketNumber}/replies`, { message });
  return toTicketWithReplies(data);
}

// ---------- Attachments ----------

// POST /tickets/:ticketNumber/attachments -> uploads ONE file (form-data, field "file").
// Backend rules: .jpg .jpeg .png .pdf .mp4, max 10 MB (else 400); no access -> 403.
export async function uploadAttachment(
  ticketNumber: string,
  file: File,
): Promise<TicketAttachment> {
  const form = new FormData();
  form.append('file', file); // "file" = the field name the backend expects

  const { data } = await http.post<ApiAttachment>(
    `/tickets/${ticketNumber}/attachments`,
    form,
    // Our axios instance defaults to JSON. This makes it send real form-data
    // (the browser adds the multipart "boundary" by itself).
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
  return toAttachment(data);
}

// DELETE /attachments/:id -> removes the file (Admin, or the person who uploaded it)
export async function deleteAttachment(id: number): Promise<void> {
  await http.delete(`/attachments/${id}`);
}

// GET /attachments/:id -> the file's bytes (with the login token), for preview or download.
// mimeType (e.g. "application/pdf") tells the browser how to show it.
export async function getAttachmentBlob(id: number, mimeType?: string): Promise<Blob> {
  const { data } = await http.get<Blob>(`/attachments/${id}`, { responseType: 'blob' });
  return mimeType ? new Blob([data], { type: mimeType }) : data;
}

// GET /attachments/:id -> downloads the file and saves it with its real name.
// (A plain <a href> would not send the login token, so it would get 401.)
export async function downloadAttachment(id: number, fileName: string): Promise<void> {
  const data = await getAttachmentBlob(id);

  const url = URL.createObjectURL(data); // a temporary link to the file in memory
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000); // free the memory
}

// An agent's public info (no email / username)
export type AgentName = { id: number; name: string; isActive: boolean };

// GET /users/agents -> every agent in the database, A-Z.
// Works for every role (Admin, Agent, User); used by the "Assigned To" filter.
export async function getAgentNames(): Promise<AgentName[]> {
  const { data } = await http.get<AgentName[]>('/users/agents');
  return data;
}

// GET /categories (public route)
export async function getCategories(): Promise<Category[]> {
  const { data } = await http.get<Category[]>('/categories');
  return data;
}

// ---------- Users (Admin only) ----------

// Agents a ticket can be assigned to: role Agent and still active.
// Reuses GET /users?role=Agent (the backend also rejects inactive agents).
export async function getAssignableAgents(): Promise<ManagedUser[]> {
  const agents = await getUsers({ role: 'Agent', limit: 100 });
  return agents.filter((agent) => agent.isActive !== false);
}

export type PaginatedUsers = {
  data: ManagedUser[];
  meta: { page: number; limit: number; total: number; totalPages: number };
};

// GET /users is paginated: returns { data, meta }. We ask for up to 100.
export async function getUsers(
  options: { page?: number; limit?: number; search?: string; role?: UserRole } = {},
): Promise<ManagedUser[]> {
  const { data } = await http.get<PaginatedUsers>('/users', {
    params: {
      page: options.page ?? 1,
      limit: options.limit ?? 100,
      search: options.search || undefined, // undefined = not sent
      role: options.role,
    },
  });
  return data.data;
}

export async function createUser(user: CreateUserInput): Promise<ManagedUser> {
  const { data } = await http.post<ManagedUser>('/users', user);
  return data;
}

// PUT /users/:id -> returns the updated user (without password)
export async function updateUser(
  id: number,
  changes: UpdateUserInput,
): Promise<ManagedUser> {
  const { data } = await http.put<ManagedUser>(`/users/${id}`, changes);
  return data;
}

export async function deleteUser(id: number): Promise<void> {
  await http.delete(`/users/${id}`);
}

// ---------- Dashboard (Admin) ----------

// GET /dashboard?from=2026-12-02&to=2026-12-08
// -> live numbers for tickets created in that period (cached 60 s on the backend)
export async function getDashboard(range: DateRange): Promise<DashboardStats> {
  const { data } = await http.get<DashboardStats>('/dashboard', { params: range });
  return data;
}

// ---------- Audit log (Admin) ----------

// GET /audit-logs?userId=1&action=UPDATE&from=2026-12-01&to=2026-12-01&page=1&limit=20
// -> { items, total, page, limit }, newest first.
// axios builds the "?..." part from `params` and leaves out undefined values.
export async function getAuditLogs(filters: AuditLogFilters): Promise<AuditLogPage> {
  const { data } = await http.get<AuditLogPage>('/audit-logs', { params: filters });
  return data;
}

// ---------- Notifications (the bell, every logged-in user) ----------

// GET /notifications -> MY 20 newest notifications + how many are unread
export async function getNotifications(): Promise<NotificationList> {
  const { data } = await http.get<NotificationList>('/notifications');
  return data;
}

// ---------- Auto-close job monitor (every logged-in user) ----------

// GET /jobs/auto-close -> settings, next run time, the 20 newest runs
export async function getAutoCloseMonitor(): Promise<AutoCloseMonitor> {
  const { data } = await http.get<AutoCloseMonitor>('/jobs/auto-close');
  return data;
}

// POST /tickets/auto-close/run (Admin) -> { closed: 2 }  ("Run now" button)
export async function runAutoCloseNow(): Promise<number> {
  const { data } = await http.post<{ closed: number }>('/tickets/auto-close/run');
  return data.closed;
}

// "WAITING_ON_USER" -> "Waiting on User" (for pages that show API values)
export function statusLabelFromApi(value: string): string {
  return STATUS_LABELS[value] ?? value;
}

// POST /notifications/:id/read -> { id, unreadCount } (the new unread number)
export async function markNotificationRead(id: number): Promise<{ id: number; unreadCount: number }> {
  const { data } = await http.post<{ id: number; unreadCount: number }>(`/notifications/${id}/read`);
  return data;
}
