import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

type Props = {
  byStatus: Record<string, number>; // from the API: { OPEN: 9, IN_PROGRESS: 3, ... }
  total: number;
};

// API status -> label and colour (same colours as the status badges)
const STATUSES = [
  { key: "OPEN", label: "Open", color: "#2563eb" },
  { key: "IN_PROGRESS", label: "In Progress", color: "#d97706" },
  { key: "WAITING_ON_AGENT", label: "Waiting on Agent", color: "#be185d" },
  { key: "WAITING_ON_USER", label: "Waiting on User", color: "#6366f1" },
  { key: "WAITING_ON_ADMIN", label: "Waiting on Admin", color: "#0e7490" },
  { key: "CLOSED", label: "Closed", color: "#16a34a" },
];

// Donut chart: how the tickets of the period divide into statuses.
// The list next to it shows every status with its number and %.
function StatusChart({ byStatus, total }: Props) {
  const rows = STATUSES.map((s) => ({ ...s, value: byStatus[s.key] ?? 0 }));
  const slices = rows.filter((r) => r.value > 0); // a 0 slice would be invisible anyway

  return (
    <div className="status-chart">
      <div className="donut">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="label"
              innerRadius="62%"
              outerRadius="95%"
              paddingAngle={slices.length > 1 ? 2 : 0}
              stroke="none"
              isAnimationActive={false}
            >
              {slices.map((s) => (
                <Cell key={s.key} fill={s.color} />
              ))}
            </Pie>
            <Tooltip formatter={(value) => [`${value} tickets`, ""]} separator="" />
          </PieChart>
        </ResponsiveContainer>
        {/* Total in the middle of the ring */}
        <div className="donut-center">
          <strong>{total}</strong>
          <span>tickets</span>
        </div>
      </div>

      <ul className="chart-legend">
        {rows.map((r) => (
          <li key={r.key} className={r.value === 0 ? "is-zero" : ""}>
            <i style={{ background: r.color }} />
            {r.label}
            <b>
              {r.value} · {total ? Math.round((r.value / total) * 100) : 0}%
            </b>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default StatusChart;
