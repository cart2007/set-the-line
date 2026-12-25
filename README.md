# Set the Line

A daily sports guessing game. Five recently finished pro and college games, no records or hints. Guess the spread and the over/under for each. The closer you are, the more points you get, up to 1,000 a day.

## Put it online

1. In the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.
2. Open **Actions > Daily games** and choose **Run workflow**.

The run picks five games and publishes the site. After that it runs by itself every morning.

## Change things

| To change | Edit |
| --- | --- |
| Scoring and slider limits for each sport | `site/scoring.js` |
| Which sports are included, how many days back | the top of `scripts/pick-games.mjs` |
| The look | `site/style.css` |
| The time new games appear | `cron` in `.github/workflows/daily.yml` (UTC) |

## Run it on your computer

```
npx serve site                  # play it
node --test scripts/test.mjs    # run the tests
node scripts/pick-games.mjs     # pick today's games
```

## Where the numbers come from

Scores and closing lines come from ESPN's public feeds. They are free and need no key, but ESPN doesn't officially document or support them, so they can change without notice. If a morning's update fails, the previous games stay up and GitHub emails you.

## Leaderboard

The leaderboard is a Supabase database. Run `database/setup.sql` there, then put the project's address and publishable key in `site/config.js`. While those are blank, the leaderboard stays hidden. Scores are worked out in the player's browser, so someone determined could submit a fake one. To remove a player, delete their row from `players`.
