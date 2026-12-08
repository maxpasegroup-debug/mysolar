export function grievanceDeadlines(now = new Date()) {
  const acknowledgedBy = new Date(now.getTime() + 48 * 3600000),
    resolvedBy = new Date(now),
    day = now.getUTCDate();
  resolvedBy.setUTCDate(1);
  resolvedBy.setUTCMonth(resolvedBy.getUTCMonth() + 1);
  const last = new Date(Date.UTC(resolvedBy.getUTCFullYear(), resolvedBy.getUTCMonth() + 1, 0)).getUTCDate();
  resolvedBy.setUTCDate(Math.min(day, last));
  return { acknowledgedBy: acknowledgedBy.toISOString(), resolvedBy: resolvedBy.toISOString() };
}
