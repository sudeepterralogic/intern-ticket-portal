import type { DateRange } from "../types/ticket";
import { lastNDays, toDay } from "../utils/dateRange";

type Props = {
  value: DateRange;
  onChange: (range: DateRange) => void;
};

const PRESETS = [7, 30, 90];

// Quick buttons (Last 7 / 30 / 90 days) + From / To date inputs.
// Every change calls onChange, and the Dashboard loads the numbers again.
function DateRangeFilter({ value, onChange }: Props) {
  const today = toDay(new Date());

  // Which quick button matches the current range (if any) -> shown as active
  const activePreset = PRESETS.find((days) => {
    const preset = lastNDays(days);
    return preset.from === value.from && preset.to === value.to;
  });

  return (
    <div className="date-range" role="group" aria-label="Date range">
      <div className="segmented">
        {PRESETS.map((days) => (
          <button
            key={days}
            type="button"
            className={activePreset === days ? "active" : ""}
            aria-pressed={activePreset === days}
            onClick={() => onChange(lastNDays(days))}
          >
            Last {days} days
          </button>
        ))}
      </div>

      <label className="date-range-field">
        <span>From</span>
        <input
          type="date"
          className="select-sm"
          value={value.from}
          max={value.to}               // From can't be after To
          onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })}
        />
      </label>

      <label className="date-range-field">
        <span>To</span>
        <input
          type="date"
          className="select-sm"
          value={value.to}
          min={value.from}             // To can't be before From
          max={today}                  // no future days
          onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })}
        />
      </label>
    </div>
  );
}

export default DateRangeFilter;
