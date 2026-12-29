# VinylKrate

Needs Home Assistant OS with version 2026.11 or newer, and a Home Assistant address that starts with `https://` and works away from home: Home Assistant Cloud (your own domain is fine) or your own setup. An extra login page in front of Home Assistant, such as Cloudflare Access, keeps the phone app out.

## Start

1. Press **Start**.
2. Install the VinylKrate app on your Android phone and open it.
3. Enter your Home Assistant address and log in. Everyone with a Home Assistant login can use VinylKrate, not only admins.

4. In the app's Settings → **Discogs**, paste a personal access token from <https://www.discogs.com/settings/developers>. It is free, and stays on your server. Everyone who uses VinylKrate in your Home Assistant searches with it.

**Open web UI** and **Show in sidebar** only show a page that says VinylKrate is running. The collection is in the phone app.

## Import your Discogs collection

In the app: Settings → **Import from Discogs**. It uses the token from step 4, shows what it found and adds nothing until you say so.

- Records you already added here are recognized. Repeats, other pressings of an album you have, CDs and records you imported and then deleted are left out unless you choose them.
- Folders become crates. What VinylKrate has no field for, such as your rating and your own Discogs fields, goes in the notes. "Good Plus" becomes Good and "Fair" becomes Poor, with the original grade in the notes.
- Tracks and other details follow in the background, about 55 records a minute. Covers take longer.
- It is a copy, not a sync. Importing again later only adds what is new on Discogs.

## Backups

Home Assistant's backups include your whole collection, with the covers, the artist photos and your Discogs token. VinylKrate stops for a moment while one is made. It also keeps its own nightly copies of the database for a week, and those from before the last three database upgrades.

To go back, restore VinylKrate from a Home Assistant backup. The nightly copies are for when there is none, and need a way into the app's data folder:

1. Stop VinylKrate.
2. Delete `vinylkrate.db`, `vinylkrate.db-wal` and `vinylkrate.db-shm`, as far as they are there. With an old `-wal` file left behind, the copy would be changed back.
3. Copy the file you want from `backups` to `vinylkrate.db`.
4. Start VinylKrate. Covers and artist photos that are missing are downloaded again.

Uninstalling VinylKrate can delete its data. Make a backup first.

## Help

Questions and bugs: <https://github.com/erwstout/vinyl-krate/issues>
