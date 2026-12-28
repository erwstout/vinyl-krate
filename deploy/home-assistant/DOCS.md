# VinylKrate

Needs Home Assistant OS with version 2026.11 or newer, and a Home Assistant address that starts with `https://` and works away from home: Home Assistant Cloud (your own domain is fine) or your own setup. An extra login page in front of Home Assistant, such as Cloudflare Access, keeps the phone app out.

## Start

1. Press **Start**.
2. Install the VinylKrate app on your Android phone and open it.
3. Enter your Home Assistant address and log in. Everyone with a Home Assistant login can use VinylKrate, not only admins.

4. In the app's Settings → **Discogs**, paste a personal access token from <https://www.discogs.com/settings/developers>. It is free, and stays on your server. Everyone who uses VinylKrate in your Home Assistant searches with it.

**Open web UI** and **Show in sidebar** only show a page that says VinylKrate is running. The collection is in the phone app.

## Backups

Home Assistant's backups include your whole collection, with the covers and your Discogs token. VinylKrate stops for a moment while one is made. It also keeps its own nightly copies of the database for a week.

Uninstalling VinylKrate can delete its data. Make a backup first.

## Help

Questions and bugs: <https://github.com/erwstout/vinyl-krate/issues>
