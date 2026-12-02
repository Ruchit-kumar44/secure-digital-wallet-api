const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function monthRangeIST(month: string) {
  const [year = 2026, m = 1] = month.split("-").map(Number);
  const start = new Date(Date.UTC(year, m - 1, 1) - IST_OFFSET_MS);
  const end = new Date(Date.UTC(year, m, 1) - IST_OFFSET_MS);
  return { start, end };
}