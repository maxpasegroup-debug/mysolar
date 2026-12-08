export const indiaDay = async (db) =>
  (
    await db.query(
      "SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS day,extract(hour FROM now() AT TIME ZONE 'Asia/Kolkata')::int AS hour"
    )
  ).rows[0];
export const shiftDay = (day, offset) => {
  const d = new Date(day + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
