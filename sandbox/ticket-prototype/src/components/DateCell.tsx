import { useState } from "react";

type Props = {
  label: string;          // "From Date" or "To Date" (for screen readers)
  value: string | null;   // "YYYY-MM-DD" or null
  min?: string | null;    // To Date cannot be before From Date
  max?: string | null;    // From Date cannot be after To Date
  // Saves the new date on the backend; returns an error message or null
  onSave: (value: string | null) => Promise<string | null>;
};

// One date box in the ticket table. Picking a date saves it straight away.
function DateCell({ label, value, min, max, onSave }: Props) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleChange = async (newValue: string) => {
    setSaving(true);
    setError(null);
    // An emptied box clears the date
    const errorMessage = await onSave(newValue === "" ? null : newValue);
    setSaving(false);
    setError(errorMessage);
  };

  return (
    <div className="date-cell">
      <input
        type="date"
        aria-label={label}
        value={value ?? ""}
        min={min ?? undefined}
        max={max ?? undefined}
        disabled={saving}
        onChange={(e) => handleChange(e.target.value)}
      />
      {error && (
        <p className="date-cell-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default DateCell;
