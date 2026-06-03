import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { UacThemeProvider } from "@buschschwick/uac-ui";
import type { ReactNode } from "react";
import { AlbumCard } from "./AlbumCard";
import type { Release } from "../types";

function Wrapper({ children }: { children: ReactNode }) {
  return <UacThemeProvider>{children}</UacThemeProvider>;
}

const baseRelease: Release = {
  id: 1,
  discogs_release_id: 12345,
  title: "Kind of Blue",
  artist: "Miles Davis",
  year: 1959,
  label: "Columbia",
  catno: "CL 1355",
  country: "US",
  genres: ["Jazz"],
  styles: ["Modal"],
  formats: ["Vinyl"],
  barcode: null,
  cover_image_url: null,
  thumb_url: null,
  notes: null,
  rating: null,
  added_at: "2024-01-01T00:00:00Z",
};

describe("AlbumCard", () => {
  it("displays the release title", () => {
    render(<AlbumCard release={baseRelease} onClick={() => {}} />, {
      wrapper: Wrapper,
    });
    expect(screen.getByText("Kind of Blue")).toBeInTheDocument();
  });

  it("displays the artist name", () => {
    render(<AlbumCard release={baseRelease} onClick={() => {}} />, {
      wrapper: Wrapper,
    });
    expect(screen.getByText(/Miles Davis/)).toBeInTheDocument();
  });

  it("includes the year alongside the artist", () => {
    render(<AlbumCard release={baseRelease} onClick={() => {}} />, {
      wrapper: Wrapper,
    });
    expect(screen.getByText(/1959/)).toBeInTheDocument();
  });

  it("shows the placeholder glyph when there is no cover art", () => {
    render(<AlbumCard release={baseRelease} onClick={() => {}} />, {
      wrapper: Wrapper,
    });
    expect(screen.getByText("◯")).toBeInTheDocument();
  });

  it("renders a cover image when thumb_url is set", () => {
    const withCover = {
      ...baseRelease,
      thumb_url: "https://i.discogs.com/thumb.jpg",
    };
    render(<AlbumCard release={withCover} onClick={() => {}} />, {
      wrapper: Wrapper,
    });
    expect(screen.getByRole("img")).toBeInTheDocument();
  });

  it("falls back to Unknown artist when artist is empty", () => {
    render(
      <AlbumCard release={{ ...baseRelease, artist: "" }} onClick={() => {}} />,
      { wrapper: Wrapper },
    );
    expect(screen.getByText(/Unknown artist/)).toBeInTheDocument();
  });

  it("calls onClick when activated", async () => {
    const handleClick = vi.fn();
    render(<AlbumCard release={baseRelease} onClick={handleClick} />, {
      wrapper: Wrapper,
    });
    screen.getByText("Kind of Blue").closest("[role=button]")?.dispatchEvent(
      new MouseEvent("click", { bubbles: true }),
    );
    expect(handleClick).toHaveBeenCalledOnce();
  });
});
