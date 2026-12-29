import { useEffect, useState } from "react";

import type { DashboardStats, DateRange } from "../types/ticket";
import { getDashboard } from "../services/api";
import { lastNDays, shortDay } from "../utils/dateRange";

import DateRangeFilter from "./DateRangeFilter";
import MetricCard from "./MetricCard";
import StatusChart from "./StatusChart";
import TicketsPerDayChart from "./TicketsPerDayChart";
import Loading from "./Loading";
import EmptyState from "./EmptyState";
import ErrorState from "./ErrorState";

// Admin's live dashboard: date filter -> GET /api/dashboard?from=&to= -> 4 cards + 2 charts
function LiveDashboard() {
  const [range, setRange] = useState<DateRange>(() => lastNDays(30));
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0); // bump it to load again (Retry)

  // Load the numbers every time the date range changes
  useEffect(() => {
    let cancelled = false; // if the dates change fast, ignore the older answer

    setLoading(true);
    setError("");

    getDashboard(range)
      .then((data) => {
        if (!cancelled) setStats(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load the dashboard.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [range, reloadKey]);

  const retry = () => setReloadKey((key) => key + 1);

  // What to show under the filter
  let body;
  if (error) {
    body = <ErrorState title="Could not load the dashboard" message={error} onRetry={retry} />;
  } else if (!stats) {
    // First load: nothing to show yet
    body = <Loading message="Loading dashboard..." />;
  } else {
    const closed = stats.byStatus.CLOSED ?? 0;
    const hours = stats.avgResolution.hours;

    body = (
      // While new numbers load, the old ones stay visible but faded
      <div className={`live-body${loading ? " is-loading" : ""}`} aria-busy={loading}>
        <div className="stat-grid">
          <MetricCard label="Total tickets" value={stats.totalTickets} hint="created in this period" icon="ticket" tone="primary" />
          <MetricCard label="Open" value={stats.totalTickets - closed} hint="not closed yet" icon="open" tone="info" />
          <MetricCard label="Closed" value={closed} hint="finished" icon="closed" tone="success" />
          <MetricCard
            label="Avg resolution"
            value={hours === null ? "—" : `${hours} h`}
            hint={hours === null ? "no closed tickets" : `over ${stats.avgResolution.closedTickets} closed`}
            icon="progress"
            tone="warning"
          />
        </div>

        {stats.totalTickets === 0 ? (
          <div className="card">
            <EmptyState
              title="No tickets in this period"
              message="No ticket was created between these dates. Try a longer date range."
            />
          </div>
        ) : (
          <div className="chart-grid">
            <section className="card">
              <h3 className="chart-title">Status split</h3>
              <p className="chart-sub">{shortDay(stats.from)} – {shortDay(stats.to)}</p>
              <StatusChart byStatus={stats.byStatus} total={stats.totalTickets} />
            </section>
            <section className="card">
              <h3 className="chart-title">Tickets per day</h3>
              <p className="chart-sub">{stats.perDay.length} days · tickets created each day</p>
              <TicketsPerDayChart perDay={stats.perDay} />
            </section>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="live-dashboard">
      <div className="live-toolbar">
        <DateRangeFilter value={range} onChange={setRange} />
        {loading && stats && <span className="live-updating" role="status">Updating...</span>}
      </div>
      {body}
    </div>
  );
}

export default LiveDashboard;
