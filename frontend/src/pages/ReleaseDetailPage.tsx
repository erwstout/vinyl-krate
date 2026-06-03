import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  Input,
  Modal,
  SectionLabel,
} from "@buschschwick/uac-ui";
import { api, imageUrl } from "../api/client";
import type { Release, TracklistTrack } from "../types";

export function ReleaseDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [release, setRelease] = useState<Release | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const releaseId = Number(id);
    api
      .getRelease(releaseId)
      .then((r) => {
        setRelease(r.release);
        setNotes(r.release.notes ?? "");
      })
      .catch((err) => setError(String(err.message ?? err)))
      .finally(() => setLoading(false));
  }, [id]);

  async function saveNotes() {
    if (!release) return;
    setSaving(true);
    try {
      const { release: updated } = await api.updateRelease(release.id, { notes });
      setRelease(updated);
    } catch (err) {
      setError(String((err as Error).message));
    } finally {
      setSaving(false);
    }
  }

  async function rate(value: number) {
    if (!release) return;
    const next = release.rating === value ? 0 : value;
    const { release: updated } = await api.updateRelease(release.id, { rating: next });
    setRelease(updated);
  }

  async function remove() {
    if (!release) return;
    await api.deleteRelease(release.id);
    navigate("/");
  }

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }
  if (error || !release) {
    return (
      <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <Box sx={{ color: "#f87171", fontFamily: "monospace", fontSize: 12 }}>
          {error ?? "Not found"}
        </Box>
        <Button variant="outlined" onClick={() => navigate("/")}>
          Back to krate
        </Button>
      </Box>
    );
  }

  const cover = imageUrl(release.cover_image_url ?? release.thumb_url);
  const tags = [...release.genres, ...release.styles];

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Button
        size="small"
        variant="outlined"
        sx={{ alignSelf: "flex-start" }}
        onClick={() => navigate("/")}
      >
        Krate
      </Button>

      <Box
        sx={{
          aspectRatio: "1 / 1",
          maxWidth: 360,
          mx: "auto",
          width: "100%",
          border: "1px solid rgba(255,255,255,0.20)",
          bgcolor: "rgba(255,255,255,0.03)",
          overflow: "hidden",
        }}
      >
        {cover && (
          <Box
            component="img"
            src={cover}
            alt={release.title}
            sx={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        )}
      </Box>

      <Box>
        <Box sx={{ fontFamily: "monospace", fontSize: 18 }}>{release.title}</Box>
        <Box sx={{ fontFamily: "monospace", fontSize: 14, color: "rgba(255,255,255,0.6)" }}>
          {release.artist || "Unknown artist"}
        </Box>
      </Box>

      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
        {[release.year, release.label, release.catno, release.country]
          .filter(Boolean)
          .map((v, i) => (
            <Chip key={i} label={String(v)} size="small" variant="outlined" />
          ))}
      </Box>

      {tags.length > 0 && (
        <Box>
          <SectionLabel>Genres &amp; styles</SectionLabel>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75, mt: 0.5 }}>
            {tags.map((t) => (
              <Chip key={t} label={t} size="small" variant="outlined" />
            ))}
          </Box>
        </Box>
      )}

      {release.tracklist && release.tracklist.length > 0 && (
        <Tracklist tracks={release.tracklist} />
      )}

      <Box>
        <SectionLabel>Rating</SectionLabel>
        <Box sx={{ display: "flex", gap: 0.5, mt: 0.5, fontSize: 22 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Box
              key={n}
              role="button"
              tabIndex={0}
              onClick={() => rate(n)}
              onKeyDown={(e) => e.key === "Enter" && rate(n)}
              sx={{
                cursor: "pointer",
                fontFamily: "monospace",
                color: (release.rating ?? 0) >= n ? "#fff" : "rgba(255,255,255,0.25)",
              }}
            >
              {"★"}
            </Box>
          ))}
        </Box>
      </Box>

      <Box>
        <SectionLabel>Notes</SectionLabel>
        <Input
          fullWidth
          multiline
          minRows={2}
          sx={{ mt: 0.5 }}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={saveNotes}
          placeholder="Pressing notes, condition, where you found it..."
        />
        {saving && (
          <Box sx={{ fontFamily: "monospace", fontSize: 10, opacity: 0.5, mt: 0.5 }}>
            saving...
          </Box>
        )}
      </Box>

      {release.discogs_release_id && (
        <Button
          variant="outlined"
          fullWidth
          component="a"
          href={`https://www.discogs.com/release/${release.discogs_release_id}`}
          target="_blank"
          rel="noreferrer"
        >
          View on Discogs
        </Button>
      )}

      <Button
        variant="outlined"
        fullWidth
        sx={{ borderColor: "#f87171", color: "#f87171" }}
        onClick={() => setConfirmDelete(true)}
      >
        Remove from krate
      </Button>

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Remove record"
      >
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <Box sx={{ fontFamily: "monospace", fontSize: 13 }}>
            Remove {JSON.stringify(release.title)} from your krate? This cannot be undone.
          </Box>
          <Box sx={{ display: "flex", gap: 1 }}>
            <Button variant="outlined" fullWidth onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button
              variant="outlined"
              fullWidth
              sx={{ borderColor: "#f87171", color: "#f87171" }}
              onClick={remove}
            >
              Remove
            </Button>
          </Box>
        </Box>
      </Modal>
    </Box>
  );
}

/**
 * Renders the tracklist grouped by vinyl side (A, B, C...). Tracks whose
 * position starts with a letter get a side divider header. Purely numeric or
 * empty positions render flat. Discogs heading tracks (empty position, non-empty
 * title) are shown as section labels rather than numbered rows.
 */
function Tracklist({ tracks }: { tracks: TracklistTrack[] }) {
  function sideOf(pos: string): string | null {
    const m = /^([A-Za-z])/.exec(pos.trim());
    return m ? m[1].toUpperCase() : null;
  }

  const hasSides = tracks.some((t) => sideOf(t.position) !== null);
  let lastSide: string | null = null;

  return (
    <Box>
      <SectionLabel>Tracklist</SectionLabel>
      <Box sx={{ mt: 0.75 }}>
        {tracks.map((track, i) => {
          const side = hasSides ? sideOf(track.position) : null;
          const isHeading = track.position === "" && track.title !== "";

          let sideHeader: string | null = null;
          if (hasSides && side !== null && side !== lastSide) {
            lastSide = side;
            sideHeader = side;
          }

          return (
            <Box key={i}>
              {sideHeader !== null && (
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    mt: i === 0 ? 0 : 1.5,
                    mb: 0.5,
                  }}
                >
                  <Box
                    sx={{
                      fontFamily: "monospace",
                      fontSize: 10,
                      letterSpacing: "0.15em",
                      color: "rgba(255,255,255,0.5)",
                    }}
                  >
                    {"SIDE " + sideHeader}
                  </Box>
                  <Divider sx={{ flex: 1, borderColor: "rgba(255,255,255,0.12)" }} />
                </Box>
              )}

              {isHeading ? (
                <Box
                  sx={{
                    fontFamily: "monospace",
                    fontSize: 11,
                    letterSpacing: "0.08em",
                    color: "rgba(255,255,255,0.45)",
                    textTransform: "uppercase",
                    py: 0.5,
                  }}
                >
                  {track.title}
                </Box>
              ) : (
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "baseline",
                    gap: 1,
                    py: "3px",
                    borderBottom: "1px solid rgba(255,255,255,0.06)",
                  }}
                >
                  <Box
                    sx={{
                      fontFamily: "monospace",
                      fontSize: 11,
                      color: "rgba(255,255,255,0.35)",
                      minWidth: 28,
                      flexShrink: 0,
                    }}
                  >
                    {track.position !== "" ? track.position : String(i + 1)}
                  </Box>
                  <Box
                    sx={{
                      fontFamily: "monospace",
                      fontSize: 13,
                      flex: 1,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {track.title}
                  </Box>
                  {track.duration && track.duration !== "" && (
                    <Box
                      sx={{
                        fontFamily: "monospace",
                        fontSize: 11,
                        color: "rgba(255,255,255,0.40)",
                        flexShrink: 0,
                        ml: 1,
                      }}
                    >
                      {track.duration}
                    </Box>
                  )}
                </Box>
              )}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
