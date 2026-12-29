# shaazzz-bot on Cloudflare Workers

The Worker runs the same bot as the [older Python version](old_bot/README.md), which is available as a rollback option.

The five CSV files live in [shaazzz/site](https://github.com/shaazzz/site/tree/main/data/results) under `data/results/`.
`scripts/fetch-data.js` downloads them into `data/` before each deploy (`npm run data` does the same locally, for tests and the Python bot).

- `national_records.csv`, `ioi_records.csv` and `ioi_history.csv` are bundled from `data/` at deploy time.
- Every 5 minutes (cron trigger in `wrangler.toml`) the Worker downloads the five files from shaazzz/site again and, when they have changed, stores them in KV and uses them in place of the bundled copy. A failed or malformed download leaves the current data in place.
- `person_extra.csv` and `extra_medals.csv` start from `data/` and live in Workers KV after the first `/approve`. The KV copy is used until the site repository versions change; then it is replaced with the site files and approvals since the last `/export` are reapplied.
- `/approve` and `/disapprove` (admin group only, as a reply to a review message) apply or reject a requested edit. A rejected request changes nothing and can no longer be approved.
- `/pending` (admin group only) lists the requests that are neither approved nor rejected yet, each linked to its review message. Only requests sent after this command was added are tracked.
- An edit can also remove a result of another competition (`extra_medals.csv`). INOI and IOI results cannot be removed.
- `/export` (admin group only) sends a zip with the five CSV files plus `changes.txt`, the approvals since the previous `/export`.

The site can submit profile edits with `POST /submit` and JSON `{ name, changes, medals, telegram? }`; accepted submissions go to the admin group for approval.
Allowed origins are `https://shaazzz.ir`, `https://www.shaazzz.ir`, `http://localhost:8000` and `http://127.0.0.1:8000`.
The endpoint accepts at most five valid submissions per IP per hour.
`GET /data` returns the result CSVs as JSON, including the current approved editable files.

## Deploy

Cloudflare builds this repository from GitHub (Workers & Pages > Create application > GitHub, Path/root directory `/`,
deploy command `npx wrangler deploy`) and redeploys on every push to `main`. The KV namespace id is in `wrangler.toml`.

Secrets, set in the dashboard under Settings > Variables and Secrets: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_GROUP_ID`
and `WEBHOOK_SECRET` (any random string of A-Z a-z 0-9 _ -).

Stop the Python bot, then open `https://<worker-url>/setup/<WEBHOOK_SECRET>` once to register the webhook.

To sync repository data, run `/export` and upload the zip's `person_extra.csv` and `extra_medals.csv` to
`data/results/` in shaazzz/site. The Worker picks up changed site data by itself within about 10 minutes
(or at once on a deploy). `/export` clears only the approvals log and leaves the KV copy in place until the
site files change. Uploading an older zip, or editing these files on GitHub before uploading the latest zip,
loses approvals that are only in the bot's latest export; those approvals remain in that zip.

## Test

```
npm run data
.venv/bin/python test/expected.py > test/expected.json      # outputs of the Python bot
npm test                                                    # the Worker must produce the same
node bench.js
```
