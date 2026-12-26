# MGBC Hymns

Worship app for Molino Grace Bible Church: hymn viewer for everyone, line-up picker for worship leaders, presenter dashboard with a projector screen, and an admin area.

Plain HTML, CSS and JavaScript with no build step. Data and live sync come from Supabase (`wh_` tables); the page only holds the publishable key.

## Screens

- `#/` hymns: number lookup in every hymnbook, search by words in titles and lyrics, the coming Sunday's line-up
- `#/h/<id>` a hymn in English or Tagalog, with credits and recordings
- `#/live` follows the presenter while a service is live (opens by itself; "Back to live" after browsing)
- `#/s/<slug>` one Sunday's line-up; `#/past` past Sundays
- `#/mine` personal line-ups saved on the device
- `#/books` browse by hymnbook number; `#/settings` text size, theme, language, singing marks
- `#/signin` team sign-in; `#/leader` line-up picker with downloadable image; `#/present` presenter; `#/screen/<slug>` projector; `#/admin` team, hymns, hymnbooks, service times

## Hosting

GitHub Pages from the `main` branch, root folder.
