# shaazzz-bot on Cloudflare Workers

Same bot as `../bot.py` (same commands, texts, search and edit flow), running as a Worker behind a Telegram webhook.

- `national_records.csv`, `ioi_records.csv` and `ioi_history.csv` are bundled from `../data` at deploy time.
- `person_extra.csv` and `extra_medals.csv` start from `../data` and live in Workers KV after the first `/approve`. The KV copy is used until the repository versions change; then it is replaced with the bundled files and approvals since the last `/export` are reapplied.
- `/export` (admin group only) sends a zip with the five CSV files plus `changes.txt`, the approvals since the previous `/export`.

## Deploy

Cloudflare builds this folder from GitHub (Workers & Pages > Create application > GitHub, root directory `worker`,
deploy command `npx wrangler deploy`) and redeploys on every push to `main`. The KV namespace id is in `wrangler.toml`.

Secrets, set in the dashboard under Settings > Variables and Secrets: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_GROUP_ID`
and `WEBHOOK_SECRET` (any random string of A-Z a-z 0-9 _ -).

Stop the Python bot, then open `https://<worker-url>/setup/<WEBHOOK_SECRET>` once to register the webhook.

The site can submit profile edits with `POST /submit` and JSON `{ name, changes, medals, telegram? }`; accepted submissions go to the admin group for approval.
Allowed origins are `https://shaazzz.ir`, `https://www.shaazzz.ir`, `http://localhost:8000` and `http://127.0.0.1:8000`.
The endpoint accepts at most five valid submissions per IP per hour.

To sync repository data, run `/export`, upload the zip's `person_extra.csv` and `extra_medals.csv` to `../data`,
and let Cloudflare redeploy. `/export` clears only the approvals log and leaves the KV copy in place until the
bundled files change. Uploading an older zip, or editing these files on GitHub before uploading the latest zip,
loses approvals that are only in the bot's latest export; those approvals remain in that zip.

## Test

```
../.venv/bin/python test/expected.py > test/expected.json   # outputs of the Python bot
npm test                                                    # the Worker must produce the same
node bench.js
```
