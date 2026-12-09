import Icon, { type IconName } from "./Icon";

type Props = {
  label: string;           // small text on top, e.g. "Open"
  value: string | number;  // the big number, e.g. 9 or "26.4 h"
  hint?: string;           // optional small line under the number
  icon: IconName;
  tone: "primary" | "info" | "warning" | "success";
};

// One KPI card. The Dashboard uses it 4 times with different props.
function MetricCard({ label, value, hint, icon, tone }: Props) {
  return (
    <div className="stat-card">
      <span className={`stat-icon tone-${tone}`}>
        <Icon name={icon} size={20} />
      </span>
      <div>
        <p className="stat-label">{label}</p>
        <p className="stat-value">{value}</p>
        {hint && <p className="metric-hint">{hint}</p>}
      </div>
    </div>
  );
}

export default MetricCard;
