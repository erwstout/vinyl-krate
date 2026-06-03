import bcrypt from "bcryptjs";
import { query } from "../db/pool.js";
import { env } from "../env.js";

/**
 * Ensure the single user exists. Runs on every boot but only does work when the
 * account is missing, so the admin credentials in the environment act as a
 * one-time seed — rotating the password is done in-app, not by editing env.
 */
export async function seedAdminUser(): Promise<void> {
  const { rows } = await query<{ count: string }>(
    "SELECT count(*)::text AS count FROM users",
  );
  if (Number(rows[0]?.count ?? "0") > 0) return;

  if (!env.admin.password) {
    console.warn(
      "[seed] No users exist and ADMIN_PASSWORD is unset — set ADMIN_USERNAME/ADMIN_PASSWORD and restart to create the account.",
    );
    return;
  }

  const hash = await bcrypt.hash(env.admin.password, 12);
  await query("INSERT INTO users (username, password_hash) VALUES ($1, $2)", [
    env.admin.username,
    hash,
  ]);
  console.log(`[seed] created user "${env.admin.username}"`);
}
