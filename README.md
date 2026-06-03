# vinyl-krate

A self-hosted vinyl record library for the homelab. Scan a barcode, and the
record — artwork, label, pressing details — lands in your krate. Built
mobile-first (you're standing at the shelf with your phone), but works fine on
desktop too.

> Single-user by design. This is *your* collection on *your* server, not a
> multi-tenant service.

## Features

- 📚 **Library** — browse your collection as a grid of cover art; search and
  sort by artist, title, year, or recently added.
- 📷 **Barcode scanning** — point your phone's camera at the barcode on the
  sleeve; vinyl-krate looks it up on [Discogs](https://www.discogs.com) and lets
  you pick the exact pressing.
- 🔎 **Manual search** — type a barcode or an artist/title when there's no
  barcode to scan.
- ⭐ **Per-record notes & ratings.**
- 🔒 **Single-user login** with a hashed password and signed session cookies.
- 🏠 **Homelab-native** — one app container + Postgres, ready to run under
  CasaOS, Unraid, Portainer, or as a **Home Assistant add-on** (ingress-aware).

## Architecture

```
┌──────────────────────────── app container ────────────────────────────┐
│  Express (TypeScript)                                                   │
│   ├── /api/auth      JWT cookie auth (single user, bcrypt)              │
│   ├── /api/library   CRUD over the collection (Postgres)               │
│   ├── /api/discogs   server-side Discogs proxy (token stays server-side)│
│   ├── /api/images    Discogs cover-art proxy + on-disk cache           │
│   └── /*             serves the built React SPA                         │
│  React + Vite + @buschschwick/uac-ui  (mobile-first, brutalist mono UI) │
└─────────────────────────────────────────────────────────────────────────┘
                                  │
                          ┌───────┴───────┐
                          │   Postgres    │
                          └───────────────┘
```

A **single image** serves both the API and the UI on one port — that's what
makes it drop-in for Home Assistant ingress / CasaOS. The Discogs token never
reaches the browser; all lookups and image fetches are proxied server-side, and
artwork is cached on disk (the `/data` volume) to stay polite with Discogs'
rate limits.

### Why Discogs?

Discogs has the deepest crowd-sourced database of physical music releases,
including per-pressing barcodes (EAN-13/UPC-A — exactly what's printed on record
sleeves), cover art, labels, and catalog numbers. The API supports
`?barcode=` search directly. It requires a free personal token and a unique
`User-Agent`.

## Quick start (docker-compose)

```bash
git clone https://github.com/erwstout/vinyl-krate
cd vinyl-krate
cp .env.example .env
# edit .env: set JWT_SECRET, ADMIN_PASSWORD, and DISCOGS_TOKEN
docker compose up -d --build
```

Open `http://localhost:8080`, sign in with the `ADMIN_USERNAME` /
`ADMIN_PASSWORD` you set, and start scanning.

> **HTTPS note:** browsers only grant camera access on `https://` or
> `localhost`. To scan from your phone over the LAN, put vinyl-krate behind a
> reverse proxy with TLS (Caddy, Traefik, Nginx Proxy Manager) — or use the
> Home Assistant add-on, which gives you TLS via ingress for free.

## Configuration

All configuration is via environment variables — see [`.env.example`](./.env.example).

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | no (8080) | Port the app listens on |
| `DATABASE_URL` | **yes** | Postgres connection string |
| `JWT_SECRET` | **yes** | Secret for signing session cookies |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | **yes (first boot)** | Seeds the single user |
| `DISCOGS_TOKEN` | for lookups | Personal token from discogs.com/settings/developers |
| `DISCOGS_USER_AGENT` | recommended | Unique UA string (Discogs requires one) |
| `IMAGE_CACHE_DIR` | no (`/data/images`) | Where proxied cover art is cached |

## Local development

```bash
npm install
# Run Postgres however you like, e.g.:
docker run -d --name krate-db -e POSTGRES_USER=vinyl -e POSTGRES_PASSWORD=vinyl \
  -e POSTGRES_DB=vinylkrate -p 5432:5432 postgres:16-alpine

export DATABASE_URL=postgres://vinyl:vinyl@localhost:5432/vinylkrate
export JWT_SECRET=dev-secret ADMIN_USERNAME=admin ADMIN_PASSWORD=admin
export DISCOGS_TOKEN=your-token

npm run dev     # backend on :8080, Vite dev server on :5173 (proxies /api)
```

- `npm run dev` — backend (watch) + frontend (Vite) together
- `npm run build` — build frontend then backend
- `npm run typecheck` — type-check both workspaces

## Home Assistant add-on

See [`ha-addon/README.md`](./ha-addon/README.md). The backend is ingress-aware:
it reads the `X-Ingress-Path` header and injects the base path into the SPA, so
routing, assets, and API calls all work behind the HA sidebar with no rebuild.

## Project layout

```
backend/          Express + TypeScript API, Postgres, Discogs/image proxies
  src/
    auth/         login, sessions, password change, admin seeding
    db/           pool + forward-only SQL migration runner
    discogs/      rate-limited Discogs client + routes
    images/       cover-art proxy with on-disk cache
    library/      collection repository + CRUD routes
frontend/         React + Vite + uac-ui SPA (mobile-first)
  src/
    pages/        Login, Library, Scan, ReleaseDetail, Settings
    components/    Layout (bottom nav), AlbumCard, BarcodeScanner
ha-addon/         Home Assistant add-on manifest + docs
Dockerfile        multi-stage build → single runtime image
docker-compose.yml  app + postgres
```

## License

Unlicense.
