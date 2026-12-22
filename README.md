# Slack Huddle Leaderboard

A Slack App Home leaderboard for huddle time and consecutive UTC days. Tracks attendance from `user_huddle_changed` over Socket Mode.

Active huddles count in whole minutes by default (`HUDDLE_INTERVAL_SECONDS=60`). Leaving settles the exact duration. Provisional time expires after 24 hours without a huddle update. Home refreshes once a minute for the 40 most recent viewers for 10 minutes after opening or interacting.

Create and install the app from [the manifest](bot/manifest.json). Set `SLACK_TEAM_ID`, `SLACK_XOXB` (bot token) and `SLACK_XAPP` (app token with `connections:write`).

Run `cd bot && npm ci && npm start` with Node 24+. Run tests with `npm test` in that directory.

The image is `ghcr.io/ingoau/slack-huddle-leaderboard:latest`. Mount writable storage at `/data` for SQLite (UID 1000).
