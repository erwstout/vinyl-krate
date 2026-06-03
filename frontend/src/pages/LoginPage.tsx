import { useState, type FormEvent } from "react";
import { Box, Button, Input, Panel, SectionLabel } from "@buschschwick/uac-ui";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api/client";

export function LoginPage() {
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(username, password);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Login failed, try again",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box
      sx={{
        minHeight: "100dvh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        p: 2,
      }}
    >
      <Panel padding={6} sx={{ width: "100%", maxWidth: 360 }}>
        <Box
          sx={{
            fontFamily: "monospace",
            textTransform: "uppercase",
            letterSpacing: "0.15em",
            fontSize: 18,
            mb: 3,
          }}
        >
          vinyl—krate
        </Box>
        <Box
          component="form"
          onSubmit={onSubmit}
          sx={{ display: "flex", flexDirection: "column", gap: 2 }}
        >
          <Box>
            <SectionLabel>Username</SectionLabel>
            <Input
              fullWidth
              value={username}
              autoComplete="username"
              onChange={(e) => setUsername(e.target.value)}
            />
          </Box>
          <Box>
            <SectionLabel>Password</SectionLabel>
            <Input
              fullWidth
              type="password"
              value={password}
              autoComplete="current-password"
              onChange={(e) => setPassword(e.target.value)}
            />
          </Box>
          {error && (
            <Box sx={{ color: "#f87171", fontFamily: "monospace", fontSize: 12 }}>
              {error}
            </Box>
          )}
          <Button type="submit" variant="outlined" disabled={busy} fullWidth>
            {busy ? "Signing in…" : "Sign in"}
          </Button>
        </Box>
      </Panel>
    </Box>
  );
}
