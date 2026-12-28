import national from "../data/national_records.csv";
import ioi from "../data/ioi_records.csv";
import history from "../data/ioi_history.csv";
import medals from "../data/extra_medals.csv";
import extra from "../data/person_extra.csv";
import { Bot } from "./bot.js";
import { missingSettings } from "./config.js";
import { handleData } from "./data.js";
import { Records } from "./records.js";
import { currentFiles, syncSite } from "./site.js";
import { handleSubmit } from "./submit.js";

const bundled = { national, ioi, history, medals, extra };

// Parse the fixed files and warm up the search while the Worker starts, not during a request.
new Records(bundled).search.getMatching("محمد حسین");

export default {
  async fetch(request, env, ctx) {
    const missing = missingSettings(env);
    if (missing.length) return new Response("shaazzz bot: missing settings: " + missing.join(", "), { status: 500 });

    const url = new URL(request.url);
    const files = await currentFiles(env.DATA, bundled);
    const bot = new Bot({ token: env.TELEGRAM_BOT_TOKEN, adminGroupId: env.TELEGRAM_ADMIN_GROUP_ID, kv: env.DATA, files, api: env.TELEGRAM_API });

    if (request.method === "POST" && url.pathname === "/webhook") {
      if (request.headers.get("x-telegram-bot-api-secret-token") !== env.WEBHOOK_SECRET) return new Response("forbidden", { status: 403 });
      const update = await request.json();
      try {
        await bot.handle(update);
      } catch (error) {
        console.error("Unhandled error while processing update", JSON.stringify(update), error && error.stack || error);
      }
      return new Response("ok"); // always 200 so Telegram does not redeliver the update
    }

    // one-time setup after deploy: GET /setup/<WEBHOOK_SECRET> registers this Worker as the bot's webhook
    if (url.pathname === "/setup/" + env.WEBHOOK_SECRET) {
      const result = await bot.telegram.call("setWebhook", {
        url: url.origin + "/webhook", secret_token: env.WEBHOOK_SECRET, allowed_updates: ["message", "callback_query"],
      });
      return Response.json({ ok: result, webhook: url.origin + "/webhook" });
    }

    if (url.pathname === "/data") return handleData(request, bot, files);
    if (url.pathname === "/submit") return handleSubmit(request, bot, env.DATA);

    return new Response("shaazzz bot");
  },

  // every few minutes: pick up changes to the data files in the site repository
  async scheduled(controller, env) {
    if (env.DATA) await syncSite(env.DATA, env.DATA_SOURCE);
  },
};
