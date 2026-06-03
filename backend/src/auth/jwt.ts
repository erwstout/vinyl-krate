import jwt from "jsonwebtoken";
import { env } from "../env.js";

export interface SessionPayload {
  uid: number;
  username: string;
}

const TOKEN_TTL = "30d";

export function signSession(payload: SessionPayload): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: TOKEN_TTL });
}

export function verifySession(token: string): SessionPayload | null {
  try {
    const decoded = jwt.verify(token, env.jwtSecret);
    if (
      typeof decoded === "object" &&
      decoded !== null &&
      "uid" in decoded &&
      "username" in decoded
    ) {
      return { uid: Number(decoded.uid), username: String(decoded.username) };
    }
    return null;
  } catch {
    return null;
  }
}

/** The cookie name used to carry the session JWT. */
export const SESSION_COOKIE = "vk_session";
