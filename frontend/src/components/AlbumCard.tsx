import { Box } from "@buschschwick/uac-ui";
import { imageUrl } from "../api/client";
import type { Release } from "../types";

/**
 * A single record in the library grid: square cover art with the title/artist
 * beneath. Cover art is loaded through the backend image proxy. When no art is
 * available we fall back to a typographic placeholder so the grid stays even.
 */
export function AlbumCard({
  release,
  onClick,
}: {
  release: Release;
  onClick: () => void;
}) {
  const src = imageUrl(release.thumb_url ?? release.cover_image_url);

  return (
    <Box
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => e.key === "Enter" && onClick()}
      sx={{
        cursor: "pointer",
        display: "flex",
        flexDirection: "column",
        gap: 0.75,
        "&:active": { opacity: 0.7 },
      }}
    >
      <Box
        sx={{
          position: "relative",
          aspectRatio: "1 / 1",
          width: "100%",
          border: "1px solid rgba(255,255,255,0.20)",
          bgcolor: "rgba(255,255,255,0.03)",
          overflow: "hidden",
        }}
      >
        {src ? (
          <Box
            component="img"
            src={src}
            alt={`${release.artist} — ${release.title}`}
            loading="lazy"
            sx={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              display: "block",
            }}
          />
        ) : (
          <Box
            sx={{
              width: "100%",
              height: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: "monospace",
              fontSize: 28,
              color: "rgba(255,255,255,0.25)",
            }}
          >
            ◯
          </Box>
        )}
      </Box>
      <Box
        sx={{
          fontFamily: "monospace",
          fontSize: 12,
          lineHeight: 1.3,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {release.title}
      </Box>
      <Box
        sx={{
          fontFamily: "monospace",
          fontSize: 11,
          color: "rgba(255,255,255,0.50)",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {release.artist || "Unknown artist"}
        {release.year ? ` · ${release.year}` : ""}
      </Box>
    </Box>
  );
}
