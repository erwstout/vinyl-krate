import type { ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Box, Typography } from "@buschschwick/uac-ui";

/**
 * Mobile-first app shell: a slim top bar with the wordmark and a fixed bottom
 * navigation (thumb-reachable). Content scrolls between them. Desktop simply
 * gets the same layout centered in a max-width column.
 */
const NAV = [
  { path: "/", label: "KRATE", glyph: "▤" },
  { path: "/scan", label: "SCAN", glyph: "◉" },
  { path: "/settings", label: "SETTINGS", glyph: "⚙" },
];

export function Layout({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const isActive = (path: string) =>
    path === "/" ? pathname === "/" || pathname.startsWith("/release") : pathname === path;

  return (
    <Box
      sx={{
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column",
        maxWidth: 720,
        mx: "auto",
        borderLeft: { sm: "1px solid rgba(255,255,255,0.10)" },
        borderRight: { sm: "1px solid rgba(255,255,255,0.10)" },
      }}
    >
      <Box
        component="header"
        sx={{
          position: "sticky",
          top: 0,
          zIndex: 10,
          px: 2,
          py: 1.5,
          borderBottom: "1px solid rgba(255,255,255,0.15)",
          bgcolor: "#000",
          backdropFilter: "blur(4px)",
        }}
      >
        <Typography
          sx={{
            fontFamily: "monospace",
            textTransform: "uppercase",
            letterSpacing: "0.15em",
            fontSize: 16,
          }}
        >
          vinyl<Box component="span" sx={{ opacity: 0.4 }}>—</Box>krate
        </Typography>
      </Box>

      <Box
        component="main"
        sx={{ flex: 1, px: 2, py: 2, pb: "88px", overflowY: "auto" }}
      >
        {children}
      </Box>

      <Box
        component="nav"
        sx={{
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          maxWidth: 720,
          mx: "auto",
          display: "flex",
          borderTop: "1px solid rgba(255,255,255,0.20)",
          bgcolor: "#000",
          // respect iOS home indicator
          pb: "env(safe-area-inset-bottom)",
        }}
      >
        {NAV.map((item) => {
          const active = isActive(item.path);
          return (
            <Box
              key={item.path}
              role="button"
              tabIndex={0}
              onClick={() => navigate(item.path)}
              onKeyDown={(e) => e.key === "Enter" && navigate(item.path)}
              sx={{
                flex: 1,
                py: 1.5,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 0.5,
                cursor: "pointer",
                color: active ? "#fff" : "rgba(255,255,255,0.45)",
                borderTop: active ? "2px solid #fff" : "2px solid transparent",
                userSelect: "none",
                "&:active": { bgcolor: "rgba(255,255,255,0.05)" },
              }}
            >
              <Box sx={{ fontSize: 18, lineHeight: 1 }}>{item.glyph}</Box>
              <Box
                sx={{
                  fontFamily: "monospace",
                  fontSize: 10,
                  letterSpacing: "0.1em",
                }}
              >
                {item.label}
              </Box>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
