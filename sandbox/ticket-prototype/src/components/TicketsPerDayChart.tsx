import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { shortDay } from "../utils/dateRange";

type Props = {
  perDay: { date: string; count: number }[]; // from the API, one entry per day
};

// Bar chart: one bar per day, its height = tickets created that day
function TicketsPerDayChart({ perDay }: Props) {
  return (
    <div className="bar-chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={perDay} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
          <CartesianGrid vertical={false} stroke="#e5e9f0" />
          <XAxis
            dataKey="date"
            tickFormatter={shortDay}        // "2026-12-08" -> "8 Dec"
            tick={{ fontSize: 12, fill: "#64748b" }}
            tickLine={false}
            axisLine={{ stroke: "#cfd6e2" }}
            minTickGap={16}                 // skip labels that would overlap
          />
          <YAxis
            allowDecimals={false}           // 1, 2, 3 tickets (no 1.5)
            tick={{ fontSize: 12, fill: "#64748b" }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(79, 70, 229, 0.08)" }}
            labelFormatter={(day) => shortDay(String(day))}
            formatter={(value) => [`${value} tickets`, "Created"]}
          />
          <Bar dataKey="count" fill="#4f46e5" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export default TicketsPerDayChart;
