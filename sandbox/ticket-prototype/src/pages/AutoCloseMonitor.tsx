import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import type { AppNotification, AutoCloseMonitor as Monitor, UserRole } from "../types/ticket";
import { getAutoCloseMonitor, runAutoCloseNow, statusLabelFromApi } from "../services/api";
import { getSocket } from "../services/socket";
import EmptyState from "../components/EmptyState";
import ErrorState from "../components/ErrorState";
import Loading from "../components/Loading";
import Icon from "../components/Icon";

// Page for every role: shows the auto-close job (cron) - its settings, when it
// checks next, and what each run closed. GET /api/jobs/auto-close
//   Admin       -> every closed ticket + a "Run now" button
//   Agent/User  -> only THEIR tickets in each run
// It reloads every minute, and straight away when an "auto-close"
// notification arrives over the socket.

const RELOAD_EVERY_MS = 60_000;

// "2026-12-15T05:15:00.033Z" -> "15 Dec 2026, 10:45 am" (your local time)
const formatTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

// "in 7 min" / "now"
const timeUntil = (iso: string) => {
  const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
  return minutes <= 0 ? "now" : `in ${minutes} min`;
};

type Props = { role: UserRole };

function AutoCloseMonitor({ role }: Props) {
  const navigate = useNavigate();
  const isAdmin = role === "Admin";

  const [data, setData] = useState<Monitor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0); // bump it to load again

  const [running, setRunning] = useState(false);
  const [runMessage, setRunMessage] = useState("");

  // Load now, then again whenever reloadKey changes
  useEffect(() => {
    let cancelled = false;
    getAutoCloseMonitor()
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError("");
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load the monitor.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  // Reload every minute (the job may have run) and when an auto-close
  // notification arrives for me over the socket
  useEffect(() => {
    const reload = () => setReloadKey((key) => key + 1);
    const timer = window.setInterval(reload, RELOAD_EVERY_MS);

    const socket = getSocket();
    const onNotification = (n: AppNotification) => {
      if (n.type === "auto-close") reload();
    };
    socket.on("notification", onNotification);

    return () => {
      window.clearInterval(timer);
      socket.off("notification", onNotification);
    };
  }, []);

  // Admin: run the job now (same code as the 15-minute timer)
  const runNow = async () => {
    setRunning(true);
    setRunMessage("");
    try {
      const closed = await runAutoCloseNow();
      setRunMessage(
        closed === 0 ? "Checked: nothing to close." : `Closed ${closed} ticket(s).`
      );
      setReloadKey((key) => key + 1);
    } catch (err) {
      setRunMessage(err instanceof Error ? err.message : "Run failed.");
    } finally {
      setRunning(false);
    }
  };

  if (loading) return <Loading message="Loading auto-close monitor..." />;
  if (error || !data) {
    return (
      <ErrorState
        message={error || "No data."}
        onRetry={() => {
          setLoading(true);
          setReloadKey((key) => key + 1);
        }}
      />
    );
  }

  const { settings, nextRunAt, runs, scope } = data;
  const statuses = settings.statuses.map(statusLabelFromApi).join(" / ");
  const totalClosed = runs.reduce((sum, run) => sum + run.closedCount, 0);

  return (
    <section>
      <div className="page-header">
        <div>
          <h1>Auto-close monitor</h1>
          <p className="page-subtitle">
            Every {settings.checkEveryMinutes} minutes the system checks tickets.
            A ticket in {statuses} with no reply for more than {settings.closeAfterText} is
            closed automatically.
          </p>
        </div>

        {isAdmin && (
          <div className="autoclose-actions">
            {runMessage && <span className="text-muted">{runMessage}</span>}
            <button className="btn btn-primary" onClick={runNow} disabled={running}>
              {running ? "Running..." : "Run now"}
            </button>
          </div>
        )}
      </div>

      {/* ---------- Settings at a glance ---------- */}
      <div className="stat-grid">
        <div className="stat-card">
          <span className="stat-icon tone-primary"><Icon name="history" /></span>
          <div>
            <p className="stat-label">Checks every</p>
            <p className="stat-value">{settings.checkEveryMinutes} min</p>
          </div>
        </div>
        <div className="stat-card">
          <span className="stat-icon tone-warning"><Icon name="progress" /></span>
          <div>
            <p className="stat-label">Closes after no reply for</p>
            <p className="stat-value">{settings.closeAfterText}</p>
          </div>
        </div>
        <div className="stat-card">
          <span className="stat-icon tone-info"><Icon name="bell" /></span>
          <div>
            <p className="stat-label">Next check</p>
            <p className="stat-value">{nextRunAt ? timeUntil(nextRunAt) : "—"}</p>
            {nextRunAt && <p className="stat-label">{formatTime(nextRunAt)}</p>}
          </div>
        </div>
        <div className="stat-card">
          <span className="stat-icon tone-success"><Icon name="closed" /></span>
          <div>
            <p className="stat-label">
              {scope === "all" ? "Closed in the last runs" : "Your tickets closed"}
            </p>
            <p className="stat-value">{totalClosed}</p>
          </div>
        </div>
      </div>

      {/* ---------- Recent runs ---------- */}
      <div className="card card-flush">
        {scope === "mine" && (
          <p className="autoclose-note text-muted">
            Only tickets you created or are assigned to are listed.
          </p>
        )}

        {runs.length === 0 ? (
          <EmptyState
            icon="history"
            title="No runs yet"
            message={`The first check runs within ${settings.checkEveryMinutes} minutes.`}
          />
        ) : (
          <table className="autoclose-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Started by</th>
                <th>Closed</th>
                <th>Tickets</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.id}>
                  <td className="audit-nowrap">{formatTime(run.startedAt)}</td>
                  <td>
                    <span className={`badge ${run.trigger === "cron" ? "autoclose-cron" : "autoclose-manual"}`}>
                      {run.trigger === "cron" ? "Timer" : "Run now"}
                    </span>
                  </td>
                  <td>
                    {run.failed ? (
                      <span className="badge audit-delete" title={run.error ?? ""}>
                        Failed
                      </span>
                    ) : run.finishedAt === null ? (
                      <span className="text-muted">Running...</span>
                    ) : (
                      <strong>{run.closedCount}</strong>
                    )}
                  </td>
                  <td>
                    {run.tickets.length === 0 ? (
                      <span className="text-muted">—</span>
                    ) : (
                      <div className="autoclose-tickets">
                        {run.tickets.map((t) => (
                          <button
                            key={t.id}
                            className="autoclose-ticket"
                            onClick={() => navigate(`/tickets/${t.id}`)}
                            title={`Was: ${statusLabelFromApi(t.previousStatus)}`}
                          >
                            {t.ticketNumber}
                            <span className="text-muted"> · was {statusLabelFromApi(t.previousStatus)}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

export default AutoCloseMonitor;
