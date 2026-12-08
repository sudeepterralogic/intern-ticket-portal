import { Fragment, useEffect, useState } from "react";

import type { AuditAction, AuditLog, ManagedUser } from "../types/ticket";
import { getAuditLogs, getUsers } from "../services/api";
import EmptyState from "../components/EmptyState";
import ErrorState from "../components/ErrorState";
import Loading from "../components/Loading";

// Admin-only page: GET /api/audit-logs with filters + pagination.
// The BACKEND filters and pages the rows; this page only keeps the
// admin's choices in state and asks again whenever one changes.

const PAGE_SIZE = 20;

// "2026-12-01T10:03:22.228Z" -> "01 Dec 2026, 3:33 pm" (your local time)
const formatTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

// Object -> indented JSON text for the Before / After boxes
const pretty = (value: unknown) =>
  value === null || value === undefined
    ? "— (nothing)"
    : JSON.stringify(value, null, 2);

function AuditLogs() {
  // ---------- Filters (what the admin picked; "" = no filter) ----------
  const [userId, setUserId] = useState("");
  const [action, setAction] = useState<"" | AuditAction>("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  // ---------- Result from the backend ----------
  const [items, setItems] = useState<AuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0); // bump it to load again (Retry)

  // Which row is expanded (only one at a time, null = none)
  const [openId, setOpenId] = useState<number | null>(null);

  // Users for the "User" dropdown (loaded once)
  const [users, setUsers] = useState<ManagedUser[]>([]);
  useEffect(() => {
    getUsers()
      .then(setUsers)
      .catch(() => setUsers([])); // the page still works without the list
  }, []);

  // Load the logs EVERY time a filter or the page changes
  useEffect(() => {
    let cancelled = false; // if the admin clicks fast, ignore the older answer

    setLoading(true);
    setError("");

    getAuditLogs({
      userId: userId ? Number(userId) : undefined,
      action: action || undefined,
      from: from || undefined,
      to: to || undefined,
      page,
      limit: PAGE_SIZE,
    })
      .then((result) => {
        if (cancelled) return;
        setItems(result.items);
        setTotal(result.total);
        setOpenId(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Could not load the audit log.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userId, action, from, to, page, reloadKey]);

  // A new filter always starts again from page 1
  // (else you could be on page 3 of a result that has only 1 page)
  const changeFilter = (apply: () => void) => {
    apply();
    setPage(1);
  };

  const hasFilters = userId !== "" || action !== "" || from !== "" || to !== "";

  const clearFilters = () => {
    setUserId("");
    setAction("");
    setFrom("");
    setTo("");
    setPage(1);
  };

  // 47 rows, 20 per page -> 3 pages
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const firstRow = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastRow = Math.min(page * PAGE_SIZE, total);

  return (
    <section>
      <div className="page-header">
        <div>
          <h1>Audit Log</h1>
          <p className="page-subtitle">
            Every create, update and delete in the portal, newest first. Click a row to see before / after.
          </p>
        </div>
      </div>

      <div className="card card-flush">
        {/* ---------- Filters ---------- */}
        <div className="audit-filters">
          <label className="field">
            <span className="field-label">User</span>
            <select
              value={userId}
              onChange={(e) => changeFilter(() => setUserId(e.target.value))}
            >
              <option value="">All users</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name} ({user.role})
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field-label">Action</span>
            <select
              value={action}
              onChange={(e) => changeFilter(() => setAction(e.target.value as "" | AuditAction))}
            >
              <option value="">All actions</option>
              <option value="CREATE">Create</option>
              <option value="UPDATE">Update</option>
              <option value="DELETE">Delete</option>
            </select>
          </label>

          <label className="field">
            <span className="field-label">From</span>
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => changeFilter(() => setFrom(e.target.value))}
            />
          </label>

          <label className="field">
            <span className="field-label">To</span>
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => changeFilter(() => setTo(e.target.value))}
            />
          </label>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={clearFilters}
            disabled={!hasFilters}
          >
            Clear filters
          </button>
        </div>

        {/* ---------- Table ---------- */}
        {loading ? (
          <Loading message="Loading audit log..." />
        ) : error ? (
          <ErrorState message={error} onRetry={() => setReloadKey((key) => key + 1)} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No audit logs"
            message={hasFilters ? "Nothing matches these filters." : "No changes have been made yet."}
          />
        ) : (
          <div className="table-container">
            <table className="audit-table">
              <thead>
                <tr>
                  <th aria-label="Expand" />
                  <th>Time</th>
                  <th>User</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>ID</th>
                  <th>Request</th>
                </tr>
              </thead>
              <tbody>
                {items.map((log) => {
                  const isOpen = openId === log.id;

                  return (
                    // One log = TWO table rows (main row + details row), so a Fragment
                    <Fragment key={log.id}>
                      <tr
                        className={`audit-row${isOpen ? " row-selected" : ""}`}
                        onClick={() => setOpenId(isOpen ? null : log.id)}
                        aria-expanded={isOpen}
                      >
                        <td className="audit-caret">{isOpen ? "▾" : "▸"}</td>
                        <td className="audit-nowrap">{formatTime(log.createdAt)}</td>
                        <td>{log.userName ?? "—"}</td>
                        <td>
                          <span className={`badge audit-${log.action.toLowerCase()}`}>
                            {log.action}
                          </span>
                        </td>
                        <td>{log.entity}</td>
                        <td className="audit-nowrap">{log.entityId ?? "—"}</td>
                        <td className="text-muted audit-path">
                          {log.method} {log.path}
                        </td>
                      </tr>

                      {isOpen && (
                        <tr className="audit-details">
                          {/* colSpan = stretch across all 7 columns */}
                          <td colSpan={7}>
                            <div className="audit-diff">
                              <div>
                                <p className="field-label">Before</p>
                                <pre>{pretty(log.before)}</pre>
                              </div>
                              <div>
                                <p className="field-label">After</p>
                                <pre>{pretty(log.after)}</pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ---------- Pagination ---------- */}
        <div className="audit-pagination">
          <span className="text-muted">
            Showing {firstRow}–{lastRow} of {total}
          </span>
          <div className="audit-pages">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={page <= 1 || loading}
              onClick={() => setPage(page - 1)}
            >
              ‹ Prev
            </button>
            <span>
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={page >= totalPages || loading}
              onClick={() => setPage(page + 1)}
            >
              Next ›
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

export default AuditLogs;
