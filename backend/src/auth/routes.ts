import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { query } from "../db/pool.js";
import { env } from "../env.js";
import { requireAuth } from "./middleware.js";
import { SESSION_COOKIE, signSession } from "./jwt.js";

export const authRouter = Router();

const credentials = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

interface UserRow {
  id: number;
  username: string;
  password_hash: string;
}

authRouter.post("/login", async (req, res) => {
  const parsed = credentials.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "username and password are required" });
    return;
  }

  const { rows } = await query<UserRow>(
    "SELECT id, username, password_hash FROM users WHERE username = $1",
    [parsed.data.username],
  );
  const user = rows[0];
  const ok = user
    ? await bcrypt.compare(parsed.data.password, user.password_hash)
    : // Compare against a dummy hash to keep timing roughly constant when the
      // user does not exist.
      await bcrypt.compare(parsed.data.password, "$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv");

  if (!user || !ok) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  const token = signSession({ uid: user.id, username: user.username });
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.isProduction,
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
  res.json({ user: { id: user.id, username: user.username } });
});

authRouter.post("/logout", (_req, res) => {
  res.clearCookie(SESSION_COOKIE);
  res.json({ ok: true });
});

authRouter.get("/me", requireAuth, (req, res) => {
  res.json({ user: { id: req.session!.uid, username: req.session!.username } });
});

const passwordChange = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
});

authRouter.post("/password", requireAuth, async (req, res) => {
  const parsed = passwordChange.safeParse(req.body);
  if (!parsed.success) {
    res
      .status(400)
      .json({ error: "newPassword must be at least 8 characters" });
    return;
  }

  const { rows } = await query<UserRow>(
    "SELECT id, username, password_hash FROM users WHERE id = $1",
    [req.session!.uid],
  );
  const user = rows[0];
  if (!user || !(await bcrypt.compare(parsed.data.currentPassword, user.password_hash))) {
    res.status(401).json({ error: "Current password is incorrect" });
    return;
  }

  const hash = await bcrypt.hash(parsed.data.newPassword, 12);
  await query("UPDATE users SET password_hash = $1 WHERE id = $2", [
    hash,
    user.id,
  ]);
  res.json({ ok: true });
});
