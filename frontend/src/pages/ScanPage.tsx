import { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Box,
  Button,
  CircularProgress,
  Input,
  SectionLabel,
} from "@buschschwick/uac-ui";
import { api, ApiError, imageUrl } from "../api/client";
import type { DiscogsSearchResult } from "../types";
import { BarcodeScanner } from "../components/BarcodeScanner";

type Phase = "scan" | "searching" | "results";

/**
 * The add flow: scan a barcode (or type one / search by text) → look the record
 * up on Discogs → pick the right pressing → add it to the krate. Manual search
 * is the fallback when a barcode isn't recognized or isn't printed.
 */
export function ScanPage() {
  const navigate = useNavigate();
  const [phase, setPhase] = useState<Phase>("scan");
  const [results, setResults] = useState<DiscogsSearchResult[]>([]);
  const [manual, setManual] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<number | null>(null);

  const runLookup = useCallback(
    async (kind: "barcode" | "query", value: string) => {
      setError(null);
      setStatus(
        kind === "barcode" ? `Looking up barcode ${value}…` : `Searching "${value}"…`,
      );
      setPhase("searching");
      try {
        const { results } =
          kind === "barcode"
            ? await api.lookupBarcode(value)
            : await api.searchDiscogs(value);
        setResults(results);
        setStatus(
          results.length === 0
            ? "No matches found. Try a text search instead."
            : null,
        );
        setPhase("results");
      } catch (err) {
        setError(err instanceof ApiError ? err.message : String(err));
        setPhase("scan");
      }
    },
    [],
  );

  const onDetected = useCallback(
    (code: string) => {
      if (navigator.vibrate) navigator.vibrate(60);
      void runLookup("barcode", code);
    },
    [runLookup],
  );

  async function add(result: DiscogsSearchResult) {
    setAddingId(result.id);
    setError(null);
    try {
      const { release } = await api.addByDiscogsId(
        result.id,
        result.barcode?.[0],
      );
      navigate(`/release/${release.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
      setAddingId(null);
    }
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <SectionLabel>Add a record</SectionLabel>

      {phase === "scan" && (
        <BarcodeScanner onDetected={onDetected} onError={setError} />
      )}

      {phase === "searching" && (
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 2,
            py: 6,
          }}
        >
          <CircularProgress />
          <Box sx={{ fontFamily: "monospace", fontSize: 12, opacity: 0.7 }}>
            {status}
          </Box>
        </Box>
      )}

      {/* Manual barcode / text search — always available as a fallback. */}
      <Box
        component="form"
        onSubmit={(e) => {
          e.preventDefault();
          const v = manual.trim();
          if (!v) return;
          void runLookup(/^\d{8,14}$/.test(v) ? "barcode" : "query", v);
        }}
        sx={{ display: "flex", gap: 1 }}
      >
        <Input
          fullWidth
          placeholder="Barcode or artist / title…"
          value={manual}
          onChange={(e) => setManual(e.target.value)}
        />
        <Button type="submit" variant="outlined">
          Search
        </Button>
      </Box>

      {error && (
        <Box sx={{ color: "#f87171", fontFamily: "monospace", fontSize: 12 }}>
          {error}
        </Box>
      )}
      {status && phase === "results" && (
        <Box sx={{ fontFamily: "monospace", fontSize: 12, opacity: 0.6 }}>
          {status}
        </Box>
      )}

      {phase === "results" && results.length > 0 && (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
          {results.slice(0, 25).map((r) => (
            <ResultRow
              key={r.id}
              result={r}
              adding={addingId === r.id}
              disabled={addingId !== null}
              onAdd={() => add(r)}
            />
          ))}
        </Box>
      )}

      {phase === "results" && (
        <Button variant="outlined" fullWidth onClick={() => setPhase("scan")}>
          ← Back to camera
        </Button>
      )}
    </Box>
  );
}

function ResultRow({
  result,
  adding,
  disabled,
  onAdd,
}: {
  result: DiscogsSearchResult;
  adding: boolean;
  disabled: boolean;
  onAdd: () => void;
}) {
  const thumb = imageUrl(result.thumb || result.cover_image);
  return (
    <Box
      sx={{
        display: "flex",
        gap: 1.5,
        alignItems: "center",
        border: "1px solid rgba(255,255,255,0.15)",
        p: 1,
      }}
    >
      <Box
        sx={{
          width: 56,
          height: 56,
          flexShrink: 0,
          border: "1px solid rgba(255,255,255,0.15)",
          bgcolor: "rgba(255,255,255,0.03)",
          overflow: "hidden",
        }}
      >
        {thumb && (
          <Box
            component="img"
            src={thumb}
            alt=""
            loading="lazy"
            sx={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        )}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Box
          sx={{
            fontFamily: "monospace",
            fontSize: 12,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {result.title}
        </Box>
        <Box
          sx={{
            fontFamily: "monospace",
            fontSize: 11,
            color: "rgba(255,255,255,0.5)",
          }}
        >
          {[result.year, result.country, result.format?.join(", ")]
            .filter(Boolean)
            .join(" · ")}
        </Box>
      </Box>
      <Button
        size="small"
        variant="outlined"
        disabled={disabled}
        onClick={onAdd}
      >
        {adding ? "…" : "Add"}
      </Button>
    </Box>
  );
}
