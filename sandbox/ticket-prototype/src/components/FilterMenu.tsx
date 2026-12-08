import { useEffect, useRef, useState } from "react";
import type { TicketFilters } from "../services/api";

// The filters you can pick from the menu (search has its own box)
export type FilterKey = Exclude<keyof TicketFilters, "search">;

type Option = { value: string; label: string };

export type FilterField = {
  key: FilterKey;
  label: string;
  type: "text" | "date" | "options";
  placeholder?: string;
  options?: Option[];
};

type Props = {
  fields: FilterField[];
  filters: TicketFilters;
  // Set one filter; undefined removes it
  onChange: (key: FilterKey, value: string | undefined) => void;
};

// "Filter" button -> list of fields -> the next step for the chosen field:
//   Status / Priority / Assigned To -> a list of choices
//   ID / Title                      -> a text box + Apply
//   From Date / To Date             -> a date box + Apply
function FilterMenu({ fields, filters, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [field, setField] = useState<FilterField | null>(null); // null = step 1
  const [draft, setDraft] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);

  const close = () => {
    setOpen(false);
    setField(null);
  };

  // Close when clicking outside the menu or pressing Esc
  useEffect(() => {
    if (!open) return;

    const onClick = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };

    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Step 1 -> step 2
  const chooseField = (f: FilterField) => {
    setField(f);
    setDraft(filters[f.key] ?? "");
  };

  // Save the value and close the menu (this triggers the backend call)
  const apply = (value: string) => {
    if (!field) return;
    onChange(field.key, value.trim() === "" ? undefined : value.trim());
    close();
  };

  return (
    <div className="filter-menu" ref={menuRef}>
      <button
        type="button"
        className={`btn btn-ghost btn-sm filter-toggle${open ? " active" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        Filter <span aria-hidden="true">▾</span>
      </button>

      {open && (
        <div className="filter-popover" role="menu">
          {field === null ? (
            // ---------- Step 1: pick what to filter by ----------
            <>
              <p className="filter-popover-title">Filter by</p>
              {fields.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  role="menuitem"
                  className="filter-item"
                  onClick={() => chooseField(f)}
                >
                  <span>{f.label}</span>
                  <span className="filter-item-end">
                    {filters[f.key] && <span className="filter-dot" aria-label="in use" />}
                    <span aria-hidden="true">›</span>
                  </span>
                </button>
              ))}
            </>
          ) : (
            // ---------- Step 2: pick the value ----------
            <>
              <button type="button" className="filter-back" onClick={() => setField(null)}>
                <span aria-hidden="true">‹</span> {field.label}
              </button>

              {field.type === "options" ? (
                <>
                  {field.options?.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={filters[field.key] === o.value}
                      className={`filter-item${filters[field.key] === o.value ? " selected" : ""}`}
                      onClick={() => apply(o.value)}
                    >
                      <span>{o.label}</span>
                      {filters[field.key] === o.value && <span aria-hidden="true">✓</span>}
                    </button>
                  ))}
                  {field.options?.length === 0 && (
                    <p className="filter-empty">Nothing to choose yet.</p>
                  )}
                </>
              ) : (
                <form
                  className="filter-input"
                  onSubmit={(e) => {
                    e.preventDefault();
                    apply(draft);
                  }}
                >
                  <input
                    autoFocus
                    type={field.type}
                    placeholder={field.placeholder}
                    value={draft}
                    min={field.key === "toDate" ? filters.fromDate : undefined}
                    max={field.key === "fromDate" ? filters.toDate : undefined}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary btn-sm">
                    Apply
                  </button>
                </form>
              )}

              {filters[field.key] && (
                <button
                  type="button"
                  className="filter-remove"
                  onClick={() => {
                    onChange(field.key, undefined);
                    close();
                  }}
                >
                  Remove this filter
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default FilterMenu;
