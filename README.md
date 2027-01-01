<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/wordmark-on-dark.svg">
    <img src="docs/images/wordmark-on-light.svg" alt="VinylKrate" width="320">
  </picture>
</h1>

A self-hosted vinyl record collection app: an Android app for the shelf and the record store, and a server that runs in Home Assistant.

**Early days.** What works:

- **Add or check:** search by artist, title or catalog number, or scan a barcode, and see at a glance whether you already own it.
- **Collection:** a wall of covers or a list, with sorting and filters. Every record has a page with its tracks, pressing details and your copies: condition, price, store, crate and notes. Delete a record there, or hold one in the collection to select several and delete them together.
- **Wantlist:** what you are looking for, in the order a store shelves it: genre, then artist. Say which pressing and how much you want to pay. A record leaves the list when you add it to the collection.
- **Artists:** everyone in your collection with a photo, and a page for each with what you own and want by them in order of release.
- **Import from Discogs:** copies the collection you keep there, once, with your grades, folders and notes. It shows what it found before adding anything. There is no sync, and nothing on Discogs changes.

Still to come: use without a signal and your own photos.

## Try it

You need Home Assistant OS 2026.11 or newer, reachable at an `https://` address from outside, for example through Home Assistant Cloud (your own domain works too).

1. **Server:** in Home Assistant, open Settings → Apps → the app store, then ⋮ → Repositories, and add `https://github.com/erwstout/vinyl-krate`. Install VinylKrate and start it. More in [the app's guide](deploy/home-assistant/DOCS.md).
2. **Phone:** open the newest successful [CI run on main](https://github.com/erwstout/vinyl-krate/actions/workflows/ci.yml?query=branch%3Amain+event%3Apush+is%3Asuccess), download **vinylkrate-android** at the bottom (you have to be logged in to GitHub), unzip it and install the APK. These builds are for trying out: they are signed with a public debug key, so only install ones from here.
3. Open the app, enter your Home Assistant address and log in. If something doesn't load, Settings → **Connection** checks each part of the way to your server.
4. In the app's Settings → **Discogs**, paste a [personal access token](https://www.discogs.com/settings/developers). It is free, and Discogs answers nothing without one. Until then searches use MusicBrainz, which knows far fewer pressings.

## Where the details come from

The collection is in your own database. [Discogs](https://www.discogs.com) is where the server looks things up, and [MusicBrainz](https://musicbrainz.org) stands in when Discogs has nothing or can't be reached. Details are saved once, when you add a record, or in the background soon after an import.

In the background, the server then asks the same source when the album first came out, so a repressing shows both years. Records typed in by hand have no original year.

Covers are saved from the [Cover Art Archive](https://coverartarchive.org). Discogs' own pictures of covers and artists are only shown live, since its [terms](https://support.discogs.com/hc/en-us/articles/360009334593-API-Terms-of-Use) limit keeping them. VinylKrate isn't affiliated with Discogs.

Artist photos are saved from [Wikimedia Commons](https://commons.wikimedia.org), found through MusicBrainz and [Wikidata](https://www.wikidata.org), and shown with their photographer and license.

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

### The next release

Changes for the next release collect on `release/next`:

1. Open each PR against `release/next` and squash-merge it there under a title that says what it is, such as `fix: …` or `feat: …`. Nothing is released yet. Dependabot's version updates come here too; its security updates go straight to `main`.
2. Each merge runs CI on the changes together. The run's `vinylkrate-android` artifact is the app to try. Its Settings show the coming version and the CI run's number, such as `0.4.0 (build 45)`.
3. To release, open a PR from `release/next` to `main` and use **Rebase and merge**, so every change counts towards the version and gets its own line in the changelog. Then approve the release.
4. The Next release branch workflow then recreates `release/next` from `main`: right after the merge, and again once the release is out. Anything merged into it in the meantime is kept, on top of `main`.

The commits decide the version: one `feat:` among them makes it a minor. The release PR's title isn't one of those commits, but give it the type of its biggest change (`feat: release 0.4.0`, `fix: release 0.4.1`), so that a squash by mistake still gets the version right.

A feature or fix merged straight to `main` is released alone, and `release/next` is then rebased on it. If that conflicts, the workflow fails and leaves the branch alone: rebase it by hand.

Commits get new hashes when they ship. A PR branch that was made from `release/next` before that needs `git rebase --onto origin/release/next <old release/next>`; the workflow's log has the old hash. If two PRs each add a database migration, regenerate the one merged last.

### Approving a release

Open the waiting run, then **Review deployments** → `release` → **Approve and deploy**, or **Reject** to release nothing. The commits stay on `main`, so the next release includes them.

### Setup, once

- Settings → General → **Default branch**: `main`. Home Assistant reads that branch.
- Settings → Pages → **Source**: GitHub Actions. Then run the Site workflow once if it had already failed.
- Settings → Environments: one named `release`, with **Required reviewers** ticked and the owner as the only reviewer. Leave **Prevent self-review** off.
- After the first release: the [package's](https://github.com/users/erwstout/packages/container/package/vinyl-krate) settings → **Change visibility** → Public, or Home Assistant can't download the image.
