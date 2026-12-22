# shaazzz-bot on Cloudflare Workers

Same bot as `../bot.py` (same commands, texts, search and edit flow), running as a Worker behind a Telegram webhook.

- `national_records.csv`, `ioi_records.csv` and `ioi_history.csv` are bundled from `../data` at deploy time.
- `person_extra.csv` and `extra_medals.csv` start from `../data` and live in Workers KV after the first `/approve`.
- `/export` (admin group only) sends a zip with the five CSV files plus `changes.txt`, the approvals since the previous `/export`.

## Deploy

Cloudflare builds this folder from GitHub (Workers & Pages > Create application > GitHub, root directory `worker`,
deploy command `npx wrangler deploy`) and redeploys on every push to `main`. The KV namespace id is in `wrangler.toml`.

Secrets, set in the dashboard under Settings > Variables and Secrets: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_GROUP_ID`
and `WEBHOOK_SECRET` (any random string of A-Z a-z 0-9 _ -).

Stop the Python bot, then open `https://<worker-url>/setup/<WEBHOOK_SECRET>` once to register the webhook.

To change the bundled files, edit `../data` and redeploy. The two editable files are read from KV once an edit has
been approved, so hand edits to them in `../data` only take effect after deleting the KV key:
`npx wrangler kv key delete data --binding DATA --remote`.

## Test

```
../.venv/bin/python test/expected.py > test/expected.json   # outputs of the Python bot
npm test                                                    # the Worker must produce the same
node bench.js
```
