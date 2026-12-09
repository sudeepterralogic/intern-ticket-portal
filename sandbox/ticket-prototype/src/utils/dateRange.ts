import type { DateRange } from "../types/ticket";

// A Date -> "2026-12-08" using the LOCAL calendar day
// (toISOString() would give the UTC day, which is yesterday before 5:30 am in India)
export function toDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

// The last N days, today included: lastNDays(7) -> { from: 6 days ago, to: today }
export function lastNDays(days: number): DateRange {
  const today = new Date();
  const from = new Date(today);
  from.setDate(today.getDate() - (days - 1));
  return { from: toDay(from), to: toDay(today) };
}

// "2026-12-08" -> "8 Dec" (parsed as a local day, not UTC)
export function shortDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
