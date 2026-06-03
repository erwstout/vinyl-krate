import { useState, type FormEvent } from "react";
import {
  Box,
  Button,
  Divider,
  Input,
  Panel,
  SectionLabel,
} from "@buschschwick/uac-ui";
import { apiUrl, ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";

export function SettingsPage() {
  const { user, logout } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await fetch(apiUrl("/auth/password"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new ApiError(body.error ?? "Failed", res.status);
      }
      setMsg({ ok: true, text: "Password updated." });
      setCurrent("");
      setNext("");
    } catch (err) {
      setMsg({
        ok: false,
        text: err instanceof ApiError ? err.message : "Failed to update",
      });
    }
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <SectionLabel>Settings</SectionLabel>

      <Panel>
        <SectionLabel>Account</SectionLabel>
        <Box sx={{ fontFamily: "monospace", fontSize: 13, mt: 1, mb: 2 }}>
          Signed in as <strong>{user?.username}</strong>
        </Box>
        <Button variant="outlined" fullWidth onClick={() => void logout()}>
          Sign out
        </Button>
      </Panel>

      <Panel>
        <SectionLabel>Change password</SectionLabel>
        <Box
          component="form"
          onSubmit={changePassword}
          sx={{ display: "flex", flexDirection: "column", gap: 1.5, mt: 1 }}
        >
          <Input
            fullWidth
            type="password"
            placeholder="Current password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
          <Input
            fullWidth
            type="password"
            placeholder="New password (min 8 chars)"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
          {msg && (
            <Box
              sx={{
                fontFamily: "monospace",
                fontSize: 12,
                color: msg.ok ? "rgba(255,255,255,0.7)" : "#f87171",
              }}
            >
              {msg.text}
            </Box>
          )}
          <Button type="submit" variant="outlined" fullWidth>
            Update password
          </Button>
        </Box>
      </Panel>

      <Divider />
      <Box
        sx={{
          fontFamily: "monospace",
          fontSize: 10,
          color: "rgba(255,255,255,0.35)",
          textAlign: "center",
        }}
      >
        vinyl-krate · data from Discogs
      </Box>
    </Box>
  );
}
