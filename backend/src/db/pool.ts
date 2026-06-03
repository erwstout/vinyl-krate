import pg from "pg";
import { env } from "../env.js";

/**
 * A single shared connection pool for the process. `pg` queues queries when the
 * pool is saturated, which is plenty for a single-user homelab workload.
 */
export const pool = new pg.Pool({
  connectionString: env.databaseUrl,
  max: 5,
});

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<pg.QueryResult<T>> {
  return pool.query<T>(text, params as never[]);
}
