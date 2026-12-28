import assert from "node:assert/strict";
import test from "node:test";
import { Bot } from "../src/bot.js";
import { SITE_KEY } from "../src/consts.js";
import { currentFiles, syncSite } from "../src/site.js";
import { FakeKV, files } from "./helpers.js";

const NAMES = {
  "national_records.csv": "national", "ioi_records.csv": "ioi", "ioi_history.csv": "history",
  "extra_medals.csv": "medals", "person_extra.csv": "extra",
};

// Serves the given files as the site repository; Telegram calls are recorded.
function serve(site, sent = []) {
  globalThis.fetch = async (url, init) => {
    const name = url.split("/").pop();
    if (NAMES[name]) {
      const text = site[NAMES[name]];
      return { ok: text !== undefined, status: text === undefined ? 404 : 200, arrayBuffer: async () => new TextEncoder().encode(text).buffer };
    }
    const params = JSON.parse(init.body);
    sent.push(params);
    return { json: async () => ({ ok: true, result: { message_id: 1, chat: { id: params.chat_id, type: "private" }, text: params.text } }) };
  };
  return sent;
}

async function search(kv, bundled, name) {
  const sent = serve({});
  const bot = new Bot({ token: "1:token", adminGroupId: "-100", kv, files: await currentFiles(kv, bundled) });
  await bot.handle({ update_id: 1, message: { message_id: 1, chat: { id: 42, type: "private" }, from: { id: 42 }, text: "جستجو " + name } });
  return sent.at(-1).text;
}

test("site data changes reach the bot without a deploy", async () => {
  const kv = new FakeKV(), bundled = files();

  serve(bundled);
  assert.equal(await syncSite(kv), true);
  assert.equal(await currentFiles(kv, bundled), bundled);
  assert.equal(await syncSite(kv), false);

  const changed = {
    ...bundled,
    national: bundled.national.replace("بهامین شفقی", "بهامین شفقی نو"),
    extra: bundled.extra.trimEnd() + "\r\nبهامین شفقی نو,Site High School,,,,,,,,,,,,\r\n",
  };
  serve(changed);
  assert.equal(await syncSite(kv), true);
  const current = await currentFiles(kv, bundled);
  assert.equal(current.national, changed.national);
  assert.equal(await currentFiles(kv, bundled), current);
  const profile = await search(kv, bundled, "بهامین شفقی نو");
  assert.match(profile, /INOI/);
  assert.match(profile, /Site High School/);

  // a broken or missing file keeps the data the bot already has
  const stored = await kv.get(SITE_KEY);
  serve({ ...changed, national: "<html>not found</html>" });
  await assert.rejects(syncSite(kv), /unexpected header/);
  serve({ ...changed, extra: undefined });
  await assert.rejects(syncSite(kv), /404/);
  assert.equal(await kv.get(SITE_KEY), stored);

  // the site going back to the bundled content uses the bundled copy again
  serve(bundled);
  assert.equal(await syncSite(kv), true);
  assert.equal(await currentFiles(kv, bundled), bundled);
});
