<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/wordmark-on-dark.svg">
    <img src="docs/images/wordmark-on-light.svg" alt="VinylKrate" width="320">
  </picture>
</h1>

A self-hosted vinyl record collection app: an Android app for the shelf and the record store, and a server that runs in Home Assistant.

**Early days.** So far the app logs in and checks that it can reach the server. The collection itself comes next.

## Try it

You need Home Assistant OS 2026.11 or newer, reachable at an `https://` address from outside, for example through Home Assistant Cloud (your own domain works too).

1. **Server:** in Home Assistant, open Settings → Apps → the app store, then ⋮ → Repositories, and add `https://github.com/erwstout/vinyl-krate`. Install VinylKrate and start it. More in [the app's guide](deploy/home-assistant/DOCS.md).
2. **Phone:** open the newest successful [CI run](https://github.com/erwstout/vinyl-krate/actions/workflows/ci.yml), download **vinylkrate-android** at the bottom (you have to be logged in to GitHub), unzip it and install the APK. These builds are for trying out: they are signed with a public debug key.
3. Open the app, enter your Home Assistant address and log in. The app then checks a read, a write, an expired session and a picture. Turn Wi-Fi off and press **Check again** to try it over mobile data.

## How the phone reaches the server

The server opens no port. The app logs in to Home Assistant with OAuth, asks it for an [ingress](https://developers.home-assistant.io/docs/apps/presentation#ingress) session and sends every request through Home Assistant, which tells the server who is calling. All of that is in [`apps/mobile/src/homeAssistant`](apps/mobile/src/homeAssistant).

At login, Home Assistant fetches <https://erwstout.github.io/vinyl-krate/> (from [`apps/site`](apps/site)) to check where it may send people back to. If that page is down, nobody can log in. Phones that are logged in keep working.

## Local development

Needs Node 26 (see `.nvmrc`) and pnpm 12, and for the phone app the Android SDK with JDK 17.

| Package | What |
| --- | --- |
| [`apps/mobile`](apps/mobile) | `@vinylkrate/mobile`: the Android app (Expo, Expo Router, TanStack Query, typed Hono client) |
| [`apps/server`](apps/server) | `@vinylkrate/server`: Hono API, SQLite via `node:sqlite` + Drizzle |
| [`apps/site`](apps/site) | The login page on GitHub Pages. One static file, no build |
| [`packages/shared`](packages/shared) | `@vinylkrate/shared`: Zod schemas and types for server and app |
| [`packages/ui`](packages/ui) | `@vinylkrate/ui`: design tokens and native components |
| [`deploy/home-assistant`](deploy/home-assistant) | The Home Assistant app |

```sh
pnpm install
pnpm dev                                  # server on 127.0.0.1:8099, data in apps/server/data
pnpm --filter @vinylkrate/mobile android  # builds the app and starts it on a connected phone or emulator
pnpm lint                                 # Biome: code rules and formatting
pnpm format                               # fixes the formatting
pnpm typecheck
pnpm test
pnpm build
```

Outside Home Assistant the server has no login, so it only answers on the machine it runs on.

After changing `apps/server/src/db/schema.ts`, run `pnpm --filter @vinylkrate/server db:generate` and commit the new file in `apps/server/drizzle`. Migrations run on startup, after a backup.

Expo decides the versions of React, React Native and the `expo-*` packages. Update them together with `npx expo install --fix`.

## Releasing

Releases are automatic. [semantic-release](https://semantic-release.org) reads the [Conventional Commits](https://www.conventionalcommits.org) on `main`: `fix:`, `perf:` and `revert:` → patch, `feat:` → minor, anything else → no release. While VinylKrate is 0.x a breaking change is also a minor. PRs are squash-merged under the PR title.

On each push to `main` that calls for a release, the Release workflow runs CI and then waits for the owner's approval. Once approved, it builds the server's image for amd64 and arm64, smoke-tests both, tags the image, updates `CHANGELOG.md` and the version in the Home Assistant app, and publishes a GitHub release. After a failure, use **Re-run failed jobs**.

### Approving a release

Open the waiting run, then **Review deployments** → `release` → **Approve and deploy**, or **Reject** to release nothing. The commits stay on `main`, so the next release includes them.

### Setup, once

- Settings → General → **Default branch**: `main`. Home Assistant reads that branch.
- Settings → Pages → **Source**: GitHub Actions. Then run the Site workflow once if it had already failed.
- Settings → Environments: one named `release`, with **Required reviewers** ticked and the owner as the only reviewer. Leave **Prevent self-review** off.
- After the first release: the [package's](https://github.com/users/erwstout/packages/container/package/vinyl-krate) settings → **Change visibility** → Public, or Home Assistant can't download the image.
