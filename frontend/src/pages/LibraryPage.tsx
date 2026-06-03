import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Box,
  Button,
  CircularProgress,
  Input,
  MenuItem,
  Select,
  SectionLabel,
} from "@buschschwick/uac-ui";
import { api } from "../api/client";
import type { Release } from "../types";
import { AlbumCard } from "../components/AlbumCard";

const SORTS = [
  { value: "added", label: "Recently added" },
  { value: "artist", label: "Artist" },
  { value: "title", label: "Title" },
  { value: "year", label: "Year" },
];

export function LibraryPage() {
  const navigate = useNavigate();
  const [releases, setReleases] = useState<Release[]>([]);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("added");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const handle = setTimeout(() => {
      setLoading(true);
      api
        .listLibrary(search, sort)
        .then((r) => {
          if (!cancelled) setReleases(r.releases);
        })
        .catch((err) => !cancelled && setError(String(err.message ?? err)))
        .finally(() => !cancelled && setLoading(false));
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [search, sort]);

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Box sx={{ display: "flex", gap: 1, alignItems: "stretch" }}>
        <Input
          fullWidth
          placeholder="Search your krate…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select
          value={sort}
          onChange={(e) => setSort(String(e.target.value))}
          size="small"
          sx={{ minWidth: 96 }}
        >
          {SORTS.map((s) => (
            <MenuItem key={s.value} value={s.value}>
              {s.label}
            </MenuItem>
          ))}
        </Select>
      </Box>

      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
        }}
      >
        <SectionLabel>
          {loading ? "Loading…" : `${releases.length} records`}
        </SectionLabel>
        <Button
          size="small"
          variant="outlined"
          onClick={() => navigate("/scan")}
        >
          + Add
        </Button>
      </Box>

      {error && (
        <Box sx={{ color: "#f87171", fontFamily: "monospace", fontSize: 12 }}>
          {error}
        </Box>
      )}

      {loading && releases.length === 0 ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
          <CircularProgress />
        </Box>
      ) : releases.length === 0 ? (
        <Box
          sx={{
            textAlign: "center",
            py: 8,
            color: "rgba(255,255,255,0.45)",
            fontFamily: "monospace",
            fontSize: 13,
          }}
        >
          {search
            ? "No records match that search."
            : "Your krate is empty. Scan a barcode to add your first record."}
        </Box>
      ) : (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "repeat(2, 1fr)",
              sm: "repeat(3, 1fr)",
              md: "repeat(4, 1fr)",
            },
            gap: 1.5,
          }}
        >
          {releases.map((r) => (
            <AlbumCard
              key={r.id}
              release={r}
              onClick={() => navigate(`/release/${r.id}`)}
            />
          ))}
        </Box>
      )}
    </Box>
  );
}
