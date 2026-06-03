# vinyl-krate — Home Assistant add-on

This directory contains a Home Assistant add-on manifest (`config.yaml`) for
running vinyl-krate behind HA's ingress (it shows up in the sidebar, and HA
handles authentication and TLS).

## Requirements

vinyl-krate needs a PostgreSQL database. The add-on container does **not** ship
one, so pick one of:

1. **Community PostgreSQL add-on** — install it, create a `vinylkrate` database,
   and set `database_url` in this add-on's configuration to point at it (e.g.
   `postgres://vinyl:password@core-postgres:5432/vinylkrate`).
2. **External Postgres** — any reachable Postgres instance works; set
   `database_url` accordingly.

## Ingress

`ingress: true` means the app is reachable from the HA sidebar with no port
forwarding. The backend honors the `X-Ingress-Path` header HA injects, so asset
URLs, client-side routes, and API calls all resolve under the ingress prefix
without rebuilding the frontend.

## Building

This manifest expects the `vinyl-krate` image built from the repository root
`Dockerfile`. To use it as a local add-on, add an `image:` key pointing at your
registry, or build locally via the HA add-on build system. The repository root
`Dockerfile` is the single source of truth for the image.

## Configuration

| Option | Description |
| --- | --- |
| `database_url` | Postgres connection string |
| `jwt_secret` | Long random string for signing sessions (`openssl rand -hex 32`) |
| `admin_username` / `admin_password` | Seeds the single user on first boot |
| `discogs_token` | Personal token from discogs.com/settings/developers |
| `discogs_user_agent` | Unique UA string (required by Discogs API terms) |
