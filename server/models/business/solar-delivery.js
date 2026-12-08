import * as c from '../../operations/core.js';

export const pastDate = async (db, value) => {
  const d = c.date(value);
  if (!(await db.query("SELECT 1 WHERE $1::date<=(now() AT TIME ZONE 'Asia/Kolkata')::date", [d])).rowCount)
    throw c.badInput('Do not record a future visit or installation as completed.');
  return d;
};
